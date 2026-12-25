import * as path from 'node:path';
import * as vscode from 'vscode';
import type { ChatReply } from './jmxAgentViewProvider';
import type { JmxRange } from './jmxLocator';
import {
  applyFix,
  describeProblem,
  excerptRange,
  findJmxProblems,
  fixLocally,
  maskSecrets,
  type JmxProblem,
  type MaskedText,
} from './jmxProblems';
import { applyEdits, FOLLOW_UP_NOTE, hasEdit, repairPrompt } from './jmxRepair';

export const FIX_SCHEME = 'feather-wand-fix';
const SOURCE = 'Feather Wand';
const CHECK_DELAY_MS = 400;

/** Sends messages to the Agent View chat of a plan and reports the replies. */
export interface FixChat {
  sendToChat: (document: vscode.TextDocument, message: { text: string; prompt: string }) => Promise<void>;
  onDidReply: vscode.Event<ChatReply>;
}

/** What a chat reply is applied to. Kept after the first reply so a follow-up can suggest another fix. */
interface FixRequest {
  original: string;
  problem: JmxProblem;
  range: JmxRange;
  masked: MaskedText;
  /** Until the first reply, which must contain an edit. Later ones may just answer a question. */
  isWaiting: boolean;
}

interface PendingFix {
  document: vscode.TextDocument;
  original: string;
  fixed: string;
  problem: JmxProblem;
}

const isJmx = (document: vscode.TextDocument) =>
  document.uri.scheme !== FIX_SCHEME && document.uri.scheme !== 'git' && document.uri.path.toLowerCase().endsWith('.jmx');

/** Underlines broken tags and invalid values in `.jmx` text and offers an AI fix the user reviews as a diff. */
export class JmxFixer implements vscode.CodeActionProvider, vscode.TextDocumentContentProvider, vscode.Disposable {
  private readonly diagnostics = vscode.languages.createDiagnosticCollection('featherWand.jmx');
  private readonly problemsChanged = new vscode.EventEmitter<vscode.TextDocument>();
  readonly onDidChangeProblems = this.problemsChanged.event;
  private readonly timers = new Map<string, NodeJS.Timeout>();
  private readonly pending = new Map<string, PendingFix>();
  private readonly disposables: vscode.Disposable[];
  private readonly requests = new Map<string, FixRequest>();
  private fixSeq = 0;

  constructor(private readonly chat: FixChat) {
    this.disposables = [
      this.diagnostics,
      this.problemsChanged,
      vscode.workspace.onDidOpenTextDocument((document) => this.check(document)),
      vscode.workspace.onDidChangeTextDocument(({ document }) => this.scheduleCheck(document)),
      vscode.workspace.onDidCloseTextDocument((document) => {
        clearTimeout(this.timers.get(document.uri.toString()));
        this.timers.delete(document.uri.toString());
        this.diagnostics.delete(document.uri);
        this.requests.delete(document.uri.toString());
      }),
      vscode.languages.registerCodeActionsProvider({ pattern: '**/*.jmx' }, this, {
        providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
      }),
      chat.onDidReply((reply) => this.handleReply(reply)),
      vscode.workspace.registerTextDocumentContentProvider(FIX_SCHEME, this),
      vscode.commands.registerCommand('featherWand.fixWithAi', (uri?: vscode.Uri, start?: number) => this.fix(uri, start)),
      vscode.commands.registerCommand('featherWand.applyFix', (uri?: vscode.Uri) => this.settle(uri, true)),
      vscode.commands.registerCommand('featherWand.discardFix', (uri?: vscode.Uri) => this.settle(uri, false)),
    ];
    vscode.workspace.textDocuments.forEach((document) => this.check(document));
  }

  dispose() {
    this.timers.forEach((timer) => clearTimeout(timer));
    this.disposables.forEach((item) => item.dispose());
  }

  problemsFor(document: vscode.TextDocument): { message: string; line: number; start: number }[] {
    return findJmxProblems(document.getText()).map(({ message, start }) => ({
      message,
      line: document.positionAt(start).line + 1,
      start,
    }));
  }

  followUpNote(document: vscode.TextDocument): string {
    return this.requests.get(document.uri.toString())?.original === document.getText() ? FOLLOW_UP_NOTE : '';
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.pending.get(uri.toString())?.fixed ?? '';
  }

  provideCodeActions(document: vscode.TextDocument, _range: vscode.Range, context: vscode.CodeActionContext) {
    return context.diagnostics
      .filter((diagnostic) => diagnostic.source === SOURCE)
      .map((diagnostic) => {
        const action = new vscode.CodeAction('Fix with AI', vscode.CodeActionKind.QuickFix);
        action.diagnostics = [diagnostic];
        action.command = {
          command: 'featherWand.fixWithAi',
          title: 'Fix with AI',
          arguments: [document.uri, document.offsetAt(diagnostic.range.start)],
        };
        return action;
      });
  }

  private scheduleCheck(document: vscode.TextDocument) {
    if (!isJmx(document)) return;
    const key = document.uri.toString();
    clearTimeout(this.timers.get(key));
    this.timers.set(
      key,
      setTimeout(() => {
        this.timers.delete(key);
        this.check(document);
      }, CHECK_DELAY_MS),
    );
  }

  private check(document: vscode.TextDocument) {
    if (!isJmx(document) || document.isClosed) return;
    const text = document.getText();
    const problems = text.trim() === '' ? [] : findJmxProblems(text);
    this.diagnostics.set(
      document.uri,
      problems.map((problem) => {
        const diagnostic = new vscode.Diagnostic(
          new vscode.Range(document.positionAt(problem.start), document.positionAt(problem.end)),
          problem.message,
          vscode.DiagnosticSeverity.Error,
        );
        diagnostic.source = SOURCE;
        return diagnostic;
      }),
    );
    this.problemsChanged.fire(document);
  }

  private async fix(uri?: vscode.Uri, start?: number) {
    const target = uri ?? vscode.window.activeTextEditor?.document.uri;
    if (!target) return;
    try {
      const document = await vscode.workspace.openTextDocument(target);
      const original = document.getText();
      const problems = findJmxProblems(original);
      const problem = problems.find((item) => item.start === start) ?? problems[0];
      if (!problem) {
        vscode.window.showInformationMessage('No problems found in this test plan.');
        return;
      }
      const fixed = fixLocally(original, problem);
      if (fixed !== undefined) {
        await this.review({ document, original, fixed, problem });
        return;
      }
      const range = excerptRange(original, problem);
      const masked = maskSecrets(original.slice(range.start, range.end));
      await this.ask(document, { original, problem, range, masked, isWaiting: true });
    } catch (err) {
      vscode.window.showErrorMessage(`Fix with AI failed: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  private async ask(document: vscode.TextDocument, request: FixRequest, rejected?: string) {
    const { original, problem, masked } = request;
    const line = document.positionAt(problem.start).line + 1;
    const description = maskSecrets(describeProblem(original, problem, rejected)).text;
    await this.chat.sendToChat(document, {
      text: `Fix line ${line} of ${path.basename(document.uri.path)}: ${problem.message}`,
      prompt: repairPrompt(masked.text, description),
    });
    this.requests.set(document.uri.toString(), { ...request, isWaiting: true });
  }

  private async handleReply({ document, text, isComplete }: ChatReply) {
    const request = this.requests.get(document.uri.toString());
    if (!request || (!request.isWaiting && !hasEdit(text))) return;
    request.isWaiting = false;
    if (!isComplete) return;
    const { original, problem, range, masked } = request;
    if (document.getText() !== original) {
      this.requests.delete(document.uri.toString());
      vscode.window.showWarningMessage('The test plan changed after this fix was requested. Run Fix with AI again.');
      return;
    }
    try {
      const fixed = applyFix(original, range, masked.restore(applyEdits(masked.text, text)), problem);
      await this.review({ document, original, fixed, problem });
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const choice = await vscode.window.showWarningMessage(`Fix with AI: ${reason}`, 'Ask again');
      if (!choice) return;
      if (document.getText() !== original) await this.fix(document.uri);
      else await this.ask(document, request, reason).catch((e: Error) => vscode.window.showErrorMessage(e.message));
    }
  }

  private async review(fix: PendingFix) {
    for (const [previous, { document }] of this.pending) {
      if (document === fix.document) await this.settle(vscode.Uri.parse(previous), false);
    }
    const preview = vscode.Uri.from({ scheme: FIX_SCHEME, path: fix.document.uri.path, query: String(++this.fixSeq) });
    this.pending.set(preview.toString(), fix);
    await this.offer(preview, fix);
  }

  private async offer(preview: vscode.Uri, { document, problem }: PendingFix) {
    const name = path.basename(document.uri.path);
    const line = document.positionAt(problem.start).line;
    await vscode.commands.executeCommand('vscode.diff', document.uri, preview, `${name}: suggested fix`, {
      preview: false,
      selection: new vscode.Range(line, 0, line, 0),
    });
    void vscode.window
      .showInformationMessage(`Apply the suggested fix to ${name}? Nothing changes until you do.`, 'Apply', 'Discard')
      .then((choice) => {
        if (!choice) return;
        if (this.pending.has(preview.toString())) return this.settle(preview, choice === 'Apply');
        // This notification outlived its suggestion. Show the newer one, which the user has not approved.
        const newer = [...this.pending].find(([, fix]) => fix.document === document);
        return newer && choice === 'Apply' ? this.offer(vscode.Uri.parse(newer[0]), newer[1]) : undefined;
      });
  }

  private async settle(uri: vscode.Uri | undefined, apply: boolean) {
    const preview = uri ?? vscode.window.activeTextEditor?.document.uri;
    const fix = preview && this.pending.get(preview.toString());
    if (!preview || !fix) return;
    this.pending.delete(preview.toString());
    if (apply) {
      const { document, original, fixed } = fix;
      if (document.isClosed || document.getText() !== original) {
        vscode.window.showWarningMessage('The test plan changed after this fix was suggested. Run Fix with AI again.');
      } else {
        const edit = new vscode.WorkspaceEdit();
        edit.replace(document.uri, new vscode.Range(document.positionAt(0), document.positionAt(original.length)), fixed);
        await vscode.workspace.applyEdit(edit);
      }
    }
    const tabs = vscode.window.tabGroups.all
      .flatMap((group) => group.tabs)
      .filter((tab) => tab.input instanceof vscode.TabInputTextDiff && tab.input.modified.toString() === preview.toString());
    if (tabs.length > 0) await vscode.window.tabGroups.close(tabs);
  }
}
