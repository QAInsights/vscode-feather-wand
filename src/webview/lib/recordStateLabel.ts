const recordStateLabels: Record<string, string> = {
  IDLE: 'Not recording',
  STARTING: 'Starting…',
  RECORDING: 'Recording',
  STOPPING: 'Stopping…',
  DONE: 'Done',
  FAILED: 'Failed',
};

export function recordStateLabel(state: string): string {
  const normalized = state.trim().toUpperCase();
  const known = recordStateLabels[normalized];
  if (known) return known;

  const titleCased = state
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
  return titleCased || 'Unknown';
}
