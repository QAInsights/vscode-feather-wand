import * as path from 'node:path';
import * as vscode from 'vscode';
import type { DaemonClient } from '../daemon/daemonClient';
import {
  applyFix,
  describeProblem,
  excerptRange,
  findJmxProblems,
  maskSecrets,
  removeTrailingText,
  UnusableFixError,
  type JmxProblem,
} from './jmxProblems';

export const FIX_SCHEME = 'feather-wand-fix';
const SOURCE = 'Feather Wand';
const CHECK_DELAY_MS = 400;
const MAX_ATTEMPTS = 2;

interface PendingFix {
  document: vscode.TextDocument;
  original: string;
  fixed: string;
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
  private fixSeq = 0;
  private running = false;

  constructor(
    private readonly getClient: () => Promise<DaemonClient>,
    private readonly getModel: (uri: vscode.Uri) => string | undefined,
  ) {
    this.disposables = [
      this.diagnostics,
      this.problemsChanged,
      vscode.workspace.onDidOpenTextDocument((document) => this.check(document)),
      vscode.workspace.onDidChangeTextDocument(({ document }) => this.scheduleCheck(document)),
      vscode.workspace.onDidCloseTextDocument((document) => {
        clearTimeout(this.timers.get(document.uri.toString()));
        this.timers.delete(document.uri.toString());
        this.diagnostics.delete(document.uri);
        this.pending.delete(document.uri.toString());
      }),
      vscode.languages.registerCodeActionsProvider({ pattern: '**/*.jmx' }, this, {
        providedCodeActionKinds: [vscode.CodeActionKind.QuickFix],
      }),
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
    if (this.running) {
      vscode.window.showInformationMessage('Feather Wand is already working on a fix.');
      return;
    }
    this.running = true;
    try {
      const document = await vscode.workspace.openTextDocument(target);
      const original = document.getText();
      const problems = findJmxProblems(original);
      const problem = problems.find((item) => item.start === start) ?? problems[0];
      if (!problem) {
        vscode.window.showInformationMessage('No problems found in this test plan.');
        return;
      }
      const fixed = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: `Feather Wand: fixing "${problem.message}"` },
        () => this.requestFix(document.uri, original, problem),
      );
      await this.review({ document, original, fixed }, problem);
    } catch (err) {
      vscode.window.showErrorMessage(`Fix with AI failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      this.running = false;
    }
  }

  private async requestFix(uri: vscode.Uri, original: string, problem: JmxProblem): Promise<string> {
    const trimmed = removeTrailingText(original, problem);
    if (trimmed !== undefined) return trimmed;
    const range = excerptRange(original, problem);
    const masked = maskSecrets(original.slice(range.start, range.end));
    const client = await this.getClient();
    const model = this.getModel(uri) || (await client.listModels()).defaultModel;
    let rejected: string | undefined;
    for (let attempt = 1; ; attempt += 1) {
      try {
        const { text } = await client.repairJmx(model, masked.text, maskSecrets(describeProblem(original, problem, rejected)).text);
        return applyFix(original, range, masked.restore(text), problem);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (message.startsWith('Not found: POST')) {
          throw new Error('This Feather Wand plugin version cannot repair JMX text. Update the plugin and try again.');
        }
        const unusable = err instanceof UnusableFixError || /did not return a fix: [\s\S]*```/.test(message);
        if (!unusable || attempt === MAX_ATTEMPTS) throw err;
        rejected = message;
      }
    }
  }

  private async review(fix: PendingFix, problem: JmxProblem) {
    const name = path.basename(fix.document.uri.path);
    const preview = vscode.Uri.from({ scheme: FIX_SCHEME, path: fix.document.uri.path, query: String(++this.fixSeq) });
    this.pending.set(preview.toString(), fix);
    const line = fix.document.positionAt(problem.start).line;
    await vscode.commands.executeCommand('vscode.diff', fix.document.uri, preview, `${name}: suggested fix`, {
      preview: false,
      selection: new vscode.Range(line, 0, line, 0),
    });
    void vscode.window
      .showInformationMessage(`Apply the suggested fix to ${name}? Nothing changes until you do.`, 'Apply', 'Discard')
      .then((choice) => (choice ? this.settle(preview, choice === 'Apply') : undefined));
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
