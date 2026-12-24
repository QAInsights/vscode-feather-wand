import type { TranscriptEntry } from '../webviewTypes';

export function isWaitingOnUser(entry: TranscriptEntry): boolean {
  return (
    entry.question?.status === 'pending' ||
    entry.confirm?.status === 'pending' ||
    entry.review?.status === 'pending'
  );
}
