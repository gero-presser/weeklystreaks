import { describe, expect, it } from 'vitest';
import { currentWeekStats, sevenWeekStats } from './stats';
import type { Activity, Entry } from './domain';

const activities: Activity[] = [
  { id: 'a', name: 'Tennis', weeklyTarget: 2, createdAt: '2025-01-01T12:00:00' },
  { id: 'b', name: 'Lesen', weeklyTarget: 3, createdAt: '2025-01-01T12:00:00' }
];

describe('statistics', () => {
  it('counts each activity at most once per day', () => {
    const entries: Entry[] = [
      { id: '1', activityId: 'a', occurredAt: '2026-12-21T08:00:00', createdAt: '2026-12-21T08:00:00' },
      { id: '2', activityId: 'a', occurredAt: '2026-12-21T18:00:00', createdAt: '2026-12-21T18:00:00' },
      { id: '3', activityId: 'b', occurredAt: '2026-12-21T10:00:00', createdAt: '2026-12-21T10:00:00' }
    ];
    const now = new Date(2026, 11, 24, 12);
    const days = currentWeekStats(activities, entries, now);
    expect(days[0].values).toEqual({ a: 1, b: 1 });
  });

  it('creates seven week totals', () => {
    const entries: Entry[] = [
      { id: '1', activityId: 'a', occurredAt: '2026-12-21T08:00:00', createdAt: '2026-12-21T08:00:00' },
      { id: '2', activityId: 'b', occurredAt: '2026-12-22T08:00:00', createdAt: '2026-12-22T08:00:00' }
    ];
    const weeks = sevenWeekStats(activities, entries, new Date(2026, 11, 24, 12), 7);
    expect(weeks).toHaveLength(7);
    expect(weeks[6].total).toBe(2);
  });
});
