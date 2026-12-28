export const COMPLETION_HOLD_MS = 750;

export function ringProgress(count: number, target: number): number {
  if (!Number.isFinite(count) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.min(Math.max(count / target, 0), 1);
}

export function isGoalReached(count: number, target: number): boolean {
  return Number.isFinite(count) && Number.isFinite(target) && target > 0 && count >= target;
}

export function ringDash(count: number, target: number): { progress: number; dashArray: string; dashOffset: number; complete: boolean } {
  const opticalCount = Number.isFinite(count) ? Math.min(Math.max(count, 0), Math.max(target, 0)) : 0;
  const progress = ringProgress(opticalCount, target);
  const complete = progress >= 1;
  return {
    progress,
    dashArray: complete ? 'none' : `${progress * 100} ${100 - progress * 100}`,
    dashOffset: 0,
    complete
  };
}
