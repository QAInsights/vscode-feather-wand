import type { ChatMode, ReviewMode } from '../webviewTypes';

export interface QueuedMessage {
  text: string;
  expanded: string;
  mode: ChatMode;
  reviewMode: ReviewMode;
  model: string;
}

export function appendQueuedMessage(current: QueuedMessage | null, next: QueuedMessage): QueuedMessage | null {
  const text = next.text.trim();
  if (!text) return current;
  if (!current) return { ...next, text };
  return {
    ...current,
    text: `${current.text}\n\n${text}`,
    expanded: `${current.expanded}\n\n${next.expanded}`,
  };
}
