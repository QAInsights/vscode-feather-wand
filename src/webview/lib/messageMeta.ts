import type { ModelInfo } from '../../daemon/types';
import type { ChatMode } from '../webviewTypes';

const DATE = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const FULL = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  second: '2-digit',
});

/** Same wording as the JMeter plugin's message headers. */
export function relativeTime(createdAt: number, now: number): string {
  const minutes = Math.floor(Math.max(0, now - createdAt) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days}d ago` : DATE.format(createdAt);
}

export function fullTime(createdAt: number): string {
  return FULL.format(createdAt);
}

export function replySource(modelId: string, models: Pick<ModelInfo, 'id' | 'displayName'>[], mode: ChatMode): string {
  if (!modelId) return '';
  const name = models.find((model) => model.id === modelId)?.displayName || modelId.slice(modelId.indexOf(':') + 1);
  return `${name} · ${mode === 'agent' ? 'Agent' : 'Chat'}`;
}
