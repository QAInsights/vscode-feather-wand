import { useCallback, useEffect, useRef, useState } from 'react';

export const MIN_ACTIVITY_MS = 700;
const MAX_QUEUED = 12;

/** Keeps each element the agent touches highlighted long enough to notice, in order. */
export class ActivityQueue {
  private active: string | null = null;
  private pending: string[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onChange: (id: string | null) => void) {}

  enqueue(id: string): void {
    if (this.active === null) {
      this.show(id);
      return;
    }
    if (id === (this.pending[this.pending.length - 1] ?? this.active)) return;
    if (this.pending.length >= MAX_QUEUED) this.pending.shift();
    this.pending.push(id);
    if (!this.timer) this.advance();
  }

  clear(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pending = [];
    if (this.active === null) return;
    this.active = null;
    this.onChange(null);
  }

  private advance(): void {
    this.timer = null;
    const next = this.pending.shift();
    if (next !== undefined) this.show(next);
  }

  private show(id: string): void {
    this.active = id;
    this.onChange(id);
    this.timer = setTimeout(() => this.advance(), MIN_ACTIVITY_MS);
  }
}

export function usePeekActivity() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const queueRef = useRef<ActivityQueue | null>(null);
  queueRef.current ??= new ActivityQueue(setActiveId);
  useEffect(() => () => queueRef.current?.clear(), []);
  const start = useCallback((id: string) => queueRef.current?.enqueue(id), []);
  const finish = useCallback(() => queueRef.current?.clear(), []);
  return { activeId, start, finish };
}
