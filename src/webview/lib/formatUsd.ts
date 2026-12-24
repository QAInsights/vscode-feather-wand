export function formatUsd(amount: number): string {
  const value = Math.max(0, amount || 0);
  if (value === 0) return '$0.00';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}
