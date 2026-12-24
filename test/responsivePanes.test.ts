import { describe, expect, it } from 'vitest';
import { panesForBreakpoint, togglePane } from '../src/webview/lib/responsivePanes';

describe('responsive pane behavior', () => {
  it('closes overlays when narrow and opens both panes when wide', () => {
    expect(panesForBreakpoint(true)).toEqual({ sidebarOpen: false, peekOpen: false });
    expect(panesForBreakpoint(false)).toEqual({ sidebarOpen: true, peekOpen: true });
  });

  it('keeps narrow overlays mutually exclusive and toggles them independently when wide', () => {
    expect(togglePane({ sidebarOpen: false, peekOpen: true }, 'sidebar', true))
      .toEqual({ sidebarOpen: true, peekOpen: false });
    expect(togglePane({ sidebarOpen: true, peekOpen: false }, 'peek', true))
      .toEqual({ sidebarOpen: false, peekOpen: true });
    expect(togglePane({ sidebarOpen: true, peekOpen: true }, 'sidebar', false))
      .toEqual({ sidebarOpen: false, peekOpen: true });
  });
});
