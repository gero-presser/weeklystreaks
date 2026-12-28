import { describe, expect, it } from 'vitest';
import { COMPLETION_HOLD_MS, isGoalReached, ringDash, ringProgress } from './ring';

describe('ring progress', () => {
  it('uses the requested 750 ms completion hold', () => {
    expect(COMPLETION_HOLD_MS).toBe(750);
  });

  it.each([
    [0, 0],
    [1, 0.5],
    [2, 1],
    [3, 1],
    [4, 1]
  ])('clamps %i of 2 to %p', (count, expected) => {
    expect(ringProgress(count as number, 2)).toBe(expected);
  });

  it.each([
    [0, '0 100'],
    [1, '50 50'],
    [2, 'none'],
    [3, 'none'],
    [4, 'none']
  ])('uses bounded SVG dash data for %i of 2', (count, dashArray) => {
    expect(ringDash(count as number, 2).dashArray).toBe(dashArray);
  });

  it('marks overfulfillment complete', () => {
    expect(ringDash(3, 2)).toMatchObject({ progress: 1, complete: true, dashOffset: 0 });
    expect(ringDash(3, 2).dashArray).toBe('none');
  });

  it('uses target as the visual maximum for overfulfillment', () => {
    expect(ringDash(200, 2)).toMatchObject({ progress: 1, complete: true });
    expect(ringDash(3, 2).progress).toBe(ringDash(2, 2).progress);
  });

  it('recognizes goals reached or exceeded', () => {
    expect(isGoalReached(3, 3)).toBe(true);
    expect(isGoalReached(4, 3)).toBe(true);
    expect(isGoalReached(2, 3)).toBe(false);
  });
});
