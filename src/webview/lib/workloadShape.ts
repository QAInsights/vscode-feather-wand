export interface WorkloadShape {
  totalSec: number;
  points: string;
}

export function workloadShape(rampSec: number, holdSec: number): WorkloadShape {
  const totalSec = rampSec + holdSec;
  const denominator = totalSec || 1;
  const rampX = Math.round((rampSec / denominator) * 280) + 20;
  const holdX = Math.round((totalSec / denominator) * 280) + 20;
  return {
    totalSec,
    points: `20,74 ${rampX},18 ${holdX},18 300,74`,
  };
}
