import * as vscode from 'vscode';
import type { DaemonClient } from '../daemon/daemonClient';

export const GROOVY_SCHEME = 'feather-wand-groovy';

/**
 * Virtual filesystem allowing developers to edit any JSR223 element script
 * in a full VS Code `.groovy` editor tab and save changes straight back into
 * the live JMeter test plan.
 */
export class GroovyScriptProvider implements vscode.FileSystemProvider {
  private readonly emitter = new vscode.EventEmitter<vscode.FileChangeEvent[]>();
  readonly onDidChangeFile = this.emitter.event;

  private readonly cache = new Map<string, string>();
  private readonly mtimes = new Map<string, number>();

  constructor(private readonly getClient: () => DaemonClient | undefined) {}

  static uriFor(elementId: string, language = 'groovy'): vscode.Uri {
    const ext = language.toLowerCase().includes('js') ? 'js' : 'groovy';
    const encoded = encodeURIComponent(elementId);
    return vscode.Uri.parse(`${GROOVY_SCHEME}:/${encoded}.${ext}`);
  }

  private static elementIdFrom(uri: vscode.Uri): string {
    const raw = uri.path.replace(/^\/+/, '').replace(/\.(groovy|js)$/i, '');
    return decodeURIComponent(raw);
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
    const client = this.getClient();
    if (!client) {
      throw vscode.FileSystemError.Unavailable('Feather Wand daemon is not running.');
    }
    const elementId = GroovyScriptProvider.elementIdFrom(uri);
    const details = await client.getElement(elementId);
    const text = details.script ?? '';
    this.cache.set(uri.toString(), text);
    this.mtimes.set(uri.toString(), Date.now());
    return Buffer.from(text, 'utf8');
  }

  async writeFile(uri: vscode.Uri, content: Uint8Array): Promise<void> {
    const client = this.getClient();
    if (!client) {
      throw vscode.FileSystemError.Unavailable('Feather Wand daemon is not running.');
    }
    const elementId = GroovyScriptProvider.elementIdFrom(uri);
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
