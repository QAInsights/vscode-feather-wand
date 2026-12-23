import * as vscode from 'vscode';
import type { DaemonHandshake } from '../daemon/types';

export function buildMcpConfigs(handshake: DaemonHandshake) {
  const vscodeConfig = JSON.stringify(
    {
      servers: {
        'feather-wand': {
          type: 'http',
          url: handshake.mcpUrl,
          headers: { Authorization: `Bearer ${handshake.token}` },
        },
      },
    },
    null,
    2,
  );
  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        'feather-wand': {
          url: handshake.mcpUrl,
          headers: { Authorization: `Bearer ${handshake.token}` },
        },
      },
    },
    null,
    2,
  );
  const claudeCodeCmd = `claude mcp add --transport http feather-wand ${handshake.mcpUrl} --header "Authorization: Bearer ${handshake.token}"`;
  return { vscodeConfig, cursorConfig, claudeCodeCmd };
}

export interface McpProviderRegistration extends vscode.Disposable {
  notifyChanged: () => void;
}

/**
 * Registers the running headless Feather Wand daemon with VS Code's built-in
 * MCP server provider API when available (gracefully skipped on older hosts).
 */
export function registerMcpProvider(
  _context: vscode.ExtensionContext,
  getHandshake: () => DaemonHandshake | null,
): McpProviderRegistration {
  const emitter = new vscode.EventEmitter<void>();
  const lm = (vscode as unknown as {
    lm?: {
      registerMcpServerDefinitionProvider?: (
        id: string,
        provider: {
          onDidChangeMcpServerDefinitions?: vscode.Event<void>;
          provideMcpServerDefinitions: () => unknown[];
        },
      ) => vscode.Disposable;
    };
  }).lm;

  if (!lm?.registerMcpServerDefinitionProvider) {
    return {
      notifyChanged: () => emitter.fire(),
      dispose: () => emitter.dispose(),
    };
  }

  const McpHttpDef = (vscode as unknown as {
    McpHttpServerDefinition?: new (
      label: string,
      uri: vscode.Uri,
      headers?: Record<string, string>,
      version?: string,
    ) => unknown;
  }).McpHttpServerDefinition;

  const disposable = lm.registerMcpServerDefinitionProvider('featherWand.mcpServer', {
    onDidChangeMcpServerDefinitions: emitter.event,
    provideMcpServerDefinitions: () => {
      const enabled = vscode.workspace.getConfiguration('featherWand').get<boolean>('enableMcpServer', true);
      const info = getHandshake();
      if (!enabled || !info || !McpHttpDef) {
        return [];
      }
      return [
        new McpHttpDef(
          'Feather Wand JMeter MCP',
          vscode.Uri.parse(info.mcpUrl),
          { Authorization: `Bearer ${info.token}` },
          info.version,
        ),
      ];
    },
  });

  return {
    notifyChanged: () => emitter.fire(),
    dispose: () => {
      disposable.dispose();
      emitter.dispose();
    },
  };
}
