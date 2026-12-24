import * as path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SessionSummary, SessionsResponse } from '../src/daemon/types';
import { pickSessionToRestore } from '../src/editors/sessionRestore';

const session = (id: string, overrides: Partial<SessionSummary> = {}): SessionSummary => ({
  id,
  title: id,
  pinned: false,
  archived: false,
  updatedAt: 0,
  deletedAt: 0,
  model: '',
  turnCount: 1,
  testPlanKey: '',
  testPlanName: '',
  ...overrides,
});

const sessions = (items: SessionSummary[], activeSessionId = ''): SessionsResponse => ({
  activeSessionId,
  sessions: items,
  trash: [],
});

describe('pickSessionToRestore', () => {
  it('selects the newest eligible session for the normalized document path', () => {
    const filePath = path.resolve('/workspace/plans/current.jmx');
    const result = pickSessionToRestore(
      sessions([
        session('old', { testPlanKey: filePath, updatedAt: 10 }),
        session('newest', { testPlanKey: filePath, updatedAt: 30 }),
        session('other', { testPlanKey: '/workspace/plans/other.jmx', updatedAt: 50 }),
        session('archived', { testPlanKey: filePath, archived: true, updatedAt: 60 }),
        session('deleted', { testPlanKey: filePath, deletedAt: 1, updatedAt: 70 }),
        session('empty', { testPlanKey: filePath, turnCount: 0, updatedAt: 80 }),
      ]),
      '/workspace/plans/dir/../current.jmx',
    );
    expect(result?.id).toBe('newest');
  });

  it('falls back to the active session only when the path cannot identify a plan', () => {
    const current = session('active', { turnCount: 2 });
    const data = sessions([current], 'active');
    expect(pickSessionToRestore(data, '')?.id).toBe('active');
    expect(pickSessionToRestore(data, '\0invalid')?.id).toBe('active');
  });

  it('does not fall back to an unrelated active session when the path is valid', () => {
    const active = session('active', { turnCount: 2 });
    expect(pickSessionToRestore(sessions([active], 'active'), '/workspace/plans/current.jmx')).toBeNull();
  });

  it('does not fall back to an archived or empty active session', () => {
    expect(pickSessionToRestore(sessions([session('active', { archived: true })], 'active'), '')).toBeNull();
    expect(pickSessionToRestore(sessions([session('active', { turnCount: 0 })], 'active'), '')).toBeNull();
  });
});
