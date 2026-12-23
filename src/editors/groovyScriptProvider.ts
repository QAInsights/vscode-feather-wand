import * as path from 'node:path';
import * as vscode from 'vscode';
import type { DaemonClient } from '../daemon/daemonClient';

export const GROOVY_SCHEME = 'feather-wand-groovy';

export interface ParsedScriptUri {
  elementId: string;
  planPath: string | null;
}

export function parseScriptUri(uri: Pick<vscode.Uri, 'path' | 'query'>): ParsedScriptUri {
  const raw = uri.path.replace(/^\/+/, '').replace(/\.(groovy|js)$/i, '');
  const elementId = decodeURIComponent(raw);
  const params = new URLSearchParams(uri.query);
  const rawPlan = params.get('plan');
  const planPath = rawPlan && rawPlan.trim().length > 0 ? path.resolve(rawPlan) : null;
  return { elementId, planPath };
}

/**
 * Virtual filesystem allowing developers to edit any JSR223 element script
 * in a full VS Code `.groovy` editor tab and save changes straight back into
 * the owning JMeter test plan.
 */
export class GroovyScriptProvider implements vscode.FileSystemProvider {
  private readonly emitter = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  readonly onDidChangeFile = this.emitter.event;

  private readonly cache = new Map<string, string>();
  private readonly mtimes = new Map<string, number>();

  constructor(private readonly ensurePlanActive: (planPath: string) => Promise<DaemonClient>) {}

  static uriFor(elementId: string, language = 'groovy', planPath?: string): vscode.Uri {
    const ext = language.toLowerCase().includes('js') ? 'js' : 'groovy';
    const encoded = encodeURIComponent(elementId);
    const query = planPath ? `plan=${encodeURIComponent(path.resolve(planPath))}` : '';
    return vscode.Uri.from({
      scheme: GROOVY_SCHEME,
      path: `/${encoded}.${ext}`,
      query,
    });
  }

  watch(): vscode.Disposable {
    return new vscode.Disposable(() => {});
  }

  stat(uri: vscode.Uri): vscode.FileStat {
    const content = this.cache.get(uri.toString()) ?? '';
    return {
      type: vscode.FileType.File,
      ctime: 0,
      mtime: this.mtimes.get(uri.toString()) ?? Date.now(),
      size: Buffer.byteLength(content, 'utf8'),
    };
  }

  readDirectory(): [string, vscode.FileType][] {
    return [];
  }

  createDirectory(): void {}

  async readFile(uri: vscode.Uri): Promise<Uint8Array> {
    const { elementId, planPath } = parseScriptUri(uri);
    if (!planPath) {
      throw vscode.FileSystemError.Unavailable('Script tab is missing its owning .jmx test plan.');
    }
    const client = await this.ensurePlanActive(planPath);
    const details = await client.getElement(elementId);
    const text = details.script ?? '';
    this.cache.set(uri.toString(), text);
    this.mtimes.set(uri.toString(), Date.now());
    return Buffer.from(text, 'utf8');
  }

  async writeFile(uri: vscode.Uri, content: Uint8Array): Promise<void> {
    const { elementId, planPath } = parseScriptUri(uri);
    if (!planPath) {
      throw vscode.FileSystemError.Unavailable('Script tab is missing its owning .jmx test plan.');
    }
    const client = await this.ensurePlanActive(planPath);
    const active = await client.getPlan(false);
    if (!active.planPath || path.resolve(active.planPath) !== path.resolve(planPath)) {
      throw vscode.FileSystemError.Unavailable(
        `Refusing to save script: daemon active plan does not match ${path.basename(planPath)}.`,
      );
    }
    const text = Buffer.from(content).toString('utf8');
    await client.setElementScript(elementId, text);
    this.cache.set(uri.toString(), text);
    this.mtimes.set(uri.toString(), Date.now());
    this.emitter.fire([{ type: vscode.FileChangeType.Changed, uri }]);
  }

  delete(): void {
    throw vscode.FileSystemError.NoPermissions('JSR223 scripts must be removed via the test plan tree.');
  }

  rename(): void {
    throw vscode.FileSystemError.NoPermissions('Rename JSR223 elements in the test plan tree.');
  }
}
