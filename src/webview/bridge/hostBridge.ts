export interface HostMessage {
  type: string;
  [key: string]: unknown;
}

/**
 * Host-agnostic message bridge allowing the exact same React Agent View UI
 * to run inside VS Code Webviews, IntelliJ Platform JCEF (JBCefBrowser),
 * or standalone browser previews without UI code duplication.
 */
export interface HostBridge {
  readonly hostKind: 'vscode' | 'intellij-jcef' | 'standalone';
  postMessage: (msg: HostMessage) => void;
  subscribe: (listener: (msg: HostMessage) => void) => () => void;
  getState?: () => Record<string, unknown> | undefined;
  setState?: (state: Record<string, unknown>) => void;
}

declare global {
  interface Window {
    acquireVsCodeApi?: () => {
      postMessage: (msg: Record<string, unknown>) => void;
      getState?: () => Record<string, unknown> | undefined;
      setState?: (state: Record<string, unknown>) => void;
    };
    __featherWandJcefPost?: (jsonPayload: string) => void;
    __featherWandReceive?: (msg: HostMessage | string) => void;
    cefQuery?: (options: {
      request: string;
      onSuccess?: (response: string) => void;
      onFailure?: (errorCode: number, errorMessage: string) => void;
    }) => void;
  }
}

export function createVsCodeBridge(): HostBridge {
  const api = window.acquireVsCodeApi?.();
  return {
    hostKind: 'vscode',
    postMessage: (msg) => {
      api?.postMessage(msg);
    },
    getState: () => api?.getState?.(),
    setState: (state) => {
      api?.setState?.({ ...(api.getState?.() ?? {}), ...state });
    },
    subscribe: (listener) => {
      const handler = (event: MessageEvent<HostMessage>) => {
        if (event.data && typeof event.data === 'object' && typeof event.data.type === 'string') {
          listener(event.data);
        }
      };
      window.addEventListener('message', handler);
      return () => window.removeEventListener('message', handler);
    },
  };
}

/**
 * IntelliJ Platform JCEF bridge (`JBCefBrowser` + `JBCefJSQuery` / `cefQuery`).
 * The Kotlin/Java host dispatches messages by calling `window.__featherWandReceive(json)`.
 */
export function createJcefBridge(): HostBridge {
  const listeners = new Set<(msg: HostMessage) => void>();

  const dispatch = (raw: HostMessage | string) => {
    try {
      const parsed: HostMessage = typeof raw === 'string' ? (JSON.parse(raw) as HostMessage) : raw;
      if (parsed && typeof parsed.type === 'string') {
        for (const listener of listeners) {
          listener(parsed);
        }
      }
    } catch {
      // ignore malformed host payload
    }
  };

  window.__featherWandReceive = dispatch;

  return {
    hostKind: 'intellij-jcef',
    postMessage: (msg) => {
      const serialized = JSON.stringify(msg);
      if (typeof window.__featherWandJcefPost === 'function') {
        window.__featherWandJcefPost(serialized);
      } else if (typeof window.cefQuery === 'function') {
        window.cefQuery({ request: serialized });
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function createAutoBridge(): HostBridge {
  if (typeof window !== 'undefined') {
    if (typeof window.acquireVsCodeApi === 'function') {
      return createVsCodeBridge();
    }
    if (typeof window.__featherWandJcefPost === 'function' || typeof window.cefQuery === 'function') {
      return createJcefBridge();
    }
  }
  return {
    hostKind: 'standalone',
    postMessage: () => {},
    subscribe: () => () => {},
  };
}
