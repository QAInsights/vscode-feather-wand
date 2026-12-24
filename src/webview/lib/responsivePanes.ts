export interface PaneState {
  sidebarOpen: boolean;
  peekOpen: boolean;
}

export function panesForBreakpoint(isNarrow: boolean): PaneState {
  return isNarrow ? { sidebarOpen: false, peekOpen: false } : { sidebarOpen: true, peekOpen: true };
}

export function togglePane(state: PaneState, pane: 'sidebar' | 'peek', isNarrow: boolean): PaneState {
  const isOpen = pane === 'sidebar' ? state.sidebarOpen : state.peekOpen;
  if (isOpen) {
    return { ...state, [pane === 'sidebar' ? 'sidebarOpen' : 'peekOpen']: false };
  }
  if (isNarrow) {
    return pane === 'sidebar'
      ? { sidebarOpen: true, peekOpen: false }
      : { sidebarOpen: false, peekOpen: true };
  }
  return { ...state, [pane === 'sidebar' ? 'sidebarOpen' : 'peekOpen']: true };
}
