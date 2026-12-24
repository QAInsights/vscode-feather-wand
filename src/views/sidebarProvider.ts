import * as path from 'node:path';
import * as vscode from 'vscode';
import type { RuntimeStatus } from '../daemon/types';

export type SidebarItem =
  | { kind: 'status'; label: string; description: string; icon: string; command?: string }
  | { kind: 'plan'; uri: vscode.Uri; label: string; description: string };

export class FeatherWandSidebarProvider implements vscode.TreeDataProvider<SidebarItem> {
  private readonly emitter = new vscode.EventEmitter<SidebarItem | undefined>();
  readonly onDidChangeTreeData = this.emitter.event;

  private runtime: RuntimeStatus | null = null;
  private mcpUrl: string | null = null;

  constructor(private readonly extensionUri?: vscode.Uri) {}

  update(runtime: RuntimeStatus | null, mcpUrl: string | null) {
    this.runtime = runtime;
    this.mcpUrl = mcpUrl;
    this.emitter.fire(undefined);
  }

  refresh() {
    this.emitter.fire(undefined);
  }

  getTreeItem(element: SidebarItem): vscode.TreeItem {
    if (element.kind === 'status') {
      const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
      item.description = element.description;
      item.iconPath = new vscode.ThemeIcon(element.icon);
      if (element.command) {
        item.command = { command: element.command, title: element.label };
      }
      return item;
    }
    const item = new vscode.TreeItem(element.label, vscode.TreeItemCollapsibleState.None);
    item.description = element.description;
    item.resourceUri = element.uri;
    item.iconPath = this.extensionUri
      ? vscode.Uri.joinPath(this.extensionUri, 'media', 'feather-wand-32.png')
      : new vscode.ThemeIcon('file-code');
    item.command = {
      command: 'featherWand.openAgentView',
      title: 'Open in Feather Wand Agent View',
      arguments: [element.uri],
    };
    return item;
  }

  async getChildren(): Promise<SidebarItem[]> {
    const items: SidebarItem[] = [];
    if (this.runtime?.ready) {
      items.push({
        kind: 'status',
        label: 'JMeter Runtime Ready',
        description: `${this.runtime.jmeterSource} · Java ${this.runtime.javaVersion}`,
        icon: 'check',
        command: 'featherWand.configureRuntime',
      });
    } else {
      items.push({
        kind: 'status',
        label: 'Setup JMeter Runtime',
        description: 'Select JMETER_HOME or bootstrap',
        icon: 'warning',
        command: 'featherWand.configureRuntime',
      });
    }

    items.push({
      kind: 'status',
      label: this.mcpUrl ? 'Headless MCP Running' : 'Headless MCP Ready',
      description: this.mcpUrl ?? 'Starts with .jmx',
      icon: this.mcpUrl ? 'radio-tower' : 'plug',
      command: 'featherWand.copyMcpConfig',
    });

    const files = await vscode.workspace.findFiles('**/*.jmx', '**/node_modules/**', 50);
    files.sort((a, b) => a.fsPath.localeCompare(b.fsPath));
    for (const uri of files) {
      const folder = vscode.workspace.getWorkspaceFolder(uri);
      const rel = folder ? path.relative(folder.uri.fsPath, path.dirname(uri.fsPath)) : '';
      items.push({
        kind: 'plan',
        uri,
        label: path.basename(uri.fsPath),
        description: rel || '',
      });
    }

    if (files.length === 0) {
      items.push({
        kind: 'status',
        label: 'New JMeter Test Plan',
        description: 'Create a .jmx file',
        icon: 'new-file',
        command: 'featherWand.newTestPlan',
      });
    }

    return items;
  }
}
