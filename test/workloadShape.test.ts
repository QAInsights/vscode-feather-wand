import { describe, expect, it } from 'vitest';
import { workloadShape } from '../src/webview/lib/workloadShape';

describe('workloadShape', () => {
  it('uses the requested ramp and hold duration without a synthetic ramp-down', () => {
    expect(workloadShape(120, 600)).toEqual({
      totalSec: 720,
      points: '20,74 67,18 300,18 300,74',
    });
  });

  it('supports a zero hold or a zero ramp', () => {
    expect(workloadShape(120, 0)).toEqual({ totalSec: 120, points: '20,74 300,18 300,18 300,74' });
    expect(workloadShape(0, 600)).toEqual({ totalSec: 600, points: '20,74 20,18 300,18 300,74' });
  });

  it('guards the zero-duration scale', () => {
    expect(workloadShape(0, 0)).toEqual({ totalSec: 0, points: '20,74 20,18 20,18 300,74' });
  });
});
