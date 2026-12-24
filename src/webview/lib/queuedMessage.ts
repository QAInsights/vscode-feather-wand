export function appendQueuedMessage(current: string | null, next: string): string | null {
  const trimmed = next.trim();
  if (!trimmed) return current;
  return current ? `${current}\n\n${trimmed}` : trimmed;
}
