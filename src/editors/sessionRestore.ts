import * as path from 'node:path';
import type { SessionSummary, SessionsResponse } from '../daemon/types';

function canRestore(session: SessionSummary): boolean {
  return !session.archived && !session.deletedAt && session.turnCount > 0;
}

function activeSession(sessions: SessionsResponse): SessionSummary | null {
  return sessions.sessions.find((session) => session.id === sessions.activeSessionId && canRestore(session)) ?? null;
}

export function pickSessionToRestore(sessions: SessionsResponse, documentPath: string): SessionSummary | null {
  if (!documentPath.trim() || documentPath.includes('\0')) {
    return activeSession(sessions);
  }

  let testPlanKey: string;
  try {
    testPlanKey = path.resolve(documentPath);
  } catch {
    return activeSession(sessions);
  }

  return (
    sessions.sessions
      .filter((session) => canRestore(session) && session.testPlanKey === testPlanKey)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0] ?? null
  );
}
