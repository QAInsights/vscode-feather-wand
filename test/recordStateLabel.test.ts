import { describe, expect, it } from 'vitest';
import { recordStateLabel } from '../src/webview/lib/recordStateLabel';

describe('recordStateLabel', () => {
  it.each([
    ['IDLE', 'Not recording'],
    ['STARTING', 'Starting…'],
    ['RECORDING', 'Recording'],
    ['STOPPING', 'Stopping…'],
    ['DONE', 'Done'],
    ['FAILED', 'Failed'],
  ])('labels %s as %s', (state, expected) => {
    expect(recordStateLabel(state)).toBe(expected);
  });

  it('title-cases unknown states', () => {
    expect(recordStateLabel('waiting_for_input')).toBe('Waiting For Input');
  });
});
