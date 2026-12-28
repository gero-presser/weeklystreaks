import { describe, expect, it } from 'vitest';
import {
  calculateStreak,
  effectiveTarget,
  entriesForWeek,
  isoWeek,
  weekKey,
  type Activity,
  type Entry,
  type GoalChange
} from './domain';

describe('ISO calendar weeks', () => {
  it('handles ISO week 1 at a year boundary', () => {
    expect(isoWeek(new Date(2021, 0, 1))).toEqual({ year: 2020, week: 53 });
  });

  it('handles ISO week 1', () => {
    expect(isoWeek(new Date(2021, 0, 4))).toEqual({ year: 2021, week: 1 });
  });
});

describe('weekly data', () => {
  const week = '2026-12-21';
  it('counts entries in the Monday-Sunday week', () => {
    const entries: Entry[] = [
      { id: '1', activityId: 'a', occurredAt: '2026-12-21T08:00:00', createdAt: '2026-12-21T08:00:00' },
      { id: '2', activityId: 'a', occurredAt: '2026-12-27T23:59:00', createdAt: '2026-12-27T23:59:00' },
      { id: '3', activityId: 'a', occurredAt: '2026-12-28T00:01:00', createdAt: '2026-12-28T00:01:00' }
    ];
    expect(entriesForWeek(entries, week).map((entry) => entry.id)).toEqual(['1', '2']);
  });

  it('assigns ISO timestamps to the local calendar day', async () => {
    const entries: Entry[] = [
      { id: '1', activityId: 'a', occurredAt: '2026-12-21T08:00:00.000Z', createdAt: '2026-12-21T08:00:00.000Z' }
    ];
    const { entriesForWeek: inWeek } = await import('./domain');
    expect(inWeek(entries, '2026-12-21').map((entry) => entry.id)).toEqual(['1']);
  });

  it('counts at most one completion per day', async () => {
    const entries: Entry[] = [
      { id: '1', activityId: 'a', occurredAt: '2026-12-21T08:00:00', createdAt: '2026-12-21T08:00:00' },
      { id: '2', activityId: 'a', occurredAt: '2026-12-21T18:00:00', createdAt: '2026-12-21T18:00:00' }
    ];
    const { activityWeekCount } = await import('./domain');
    expect(activityWeekCount('a', entries, week)).toBe(1);
  });

  it('uses the latest applicable goal change', () => {
    const activity: Activity = { id: 'a', name: 'Laufen', weeklyTarget: 2, createdAt: '2026-12-21T12:00:00' };
    const changes: GoalChange[] = [
      { id: 'g1', activityId: 'a', effectiveWeek: '2026-12-28', target: 3 },
      { id: 'g2', activityId: 'a', effectiveWeek: '2027-01-04', target: 4 }
    ];
    expect(effectiveTarget(activity, changes, '2026-12-28')).toBe(3);
  });

  it('does not let an unfinished running week break a prior streak', () => {
    const activity: Activity = { id: 'a', name: 'Laufen', weeklyTarget: 2, createdAt: '2025-12-29T12:00:00' };
    const entries: Entry[] = [
      { id: '1', activityId: 'a', occurredAt: '2026-12-14T12:00:00', createdAt: '2026-12-14T12:00:00' },
      { id: '2', activityId: 'a', occurredAt: '2026-12-15T12:00:00', createdAt: '2026-12-15T12:00:00' }
    ];
    const now = new Date(2026, 11, 24, 12);
    expect(weekKey(now)).toBe('2026-12-21');
    expect(calculateStreak(activity, entries, [], now).current).toBe(1);
  });
});
