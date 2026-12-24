export function preflightSummaryLabel(problemCount: number): string {
  return `Preflight check found ${problemCount} ${problemCount === 1 ? 'problem' : 'problems'}`;
}

export function preflightSeverityLabel(severity: string): string | null {
  return severity.toUpperCase() === 'NOT_VERIFIED' ? 'Not verified' : null;
}
