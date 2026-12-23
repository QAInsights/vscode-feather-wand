import React from 'react';
import { createRoot, type Root } from 'react-dom/client';
import './styles/h3-theme.css';
import { App } from './App';
import { createAutoBridge, createJcefBridge, createVsCodeBridge, type HostBridge } from './bridge/hostBridge';

export { App, createAutoBridge, createJcefBridge, createVsCodeBridge };
export type { HostBridge };

export function mountAgentView(container: HTMLElement, bridge?: HostBridge): Root {
  const root = createRoot(container);
  root.render(
    <React.StrictMode>
      <App bridge={bridge ?? createAutoBridge()} />
    </React.StrictMode>,
  );
  return root;
}

declare global {
  interface Window {
    FeatherWandAgentView?: {
      mount: typeof mountAgentView;
      createAutoBridge: typeof createAutoBridge;
      createJcefBridge: typeof createJcefBridge;
      createVsCodeBridge: typeof createVsCodeBridge;
    };
  }
}

if (typeof window !== 'undefined') {
  window.FeatherWandAgentView = {
    mount: mountAgentView,
    createAutoBridge,
    createJcefBridge,
    createVsCodeBridge,
  };
}
