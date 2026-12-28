import { addDays, dateKey, parseLocalDate, startOfWeek } from './domain';
import type { Activity, Entry } from './domain';

export interface DayStat {
  key: string;
  label: string;
  values: Record<string, number>;
  total: number;
}

export interface WeekStat {
  key: string;
  label: string;
  values: Record<string, number>;
  total: number;
}

export function completedActivityIds(entries: Entry[], activityIds: string[], day: Date): string[] {
  const key = dateKey(day);
  return activityIds.filter((activityId) =>
    entries.some((entry) => entry.activityId === activityId && dateKey(new Date(entry.occurredAt)) === key)
  );
}

export function currentWeekStats(activities: Activity[], entries: Entry[], now = new Date()): DayStat[] {
  const labels = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  const monday = startOfWeek(now);
  return labels.map((label, index) => {
    const day = addDays(monday, index);
    const values: Record<string, number> = {};
    activities.forEach((activity) => {
      values[activity.id] = completedActivityIds(entries, [activity.id], day).length;
    });
    return {
      key: dateKey(day),
      label,
      values,
      total: Object.values(values).reduce((sum, value) => sum + value, 0)
    };
  });
}

export function sevenWeekStats(activities: Activity[], entries: Entry[], now = new Date(), count = 7): WeekStat[] {
  const currentMonday = startOfWeek(now);
  return Array.from({ length: count }, (_, index) => {
    const monday = addDays(currentMonday, -7 * (count - 1 - index));
    const values: Record<string, number> = {};
    activities.forEach((activity) => {
      values[activity.id] = 0;
      for (let dayIndex = 0; dayIndex < 7; dayIndex += 1) {
        values[activity.id] += completedActivityIds(entries, [activity.id], addDays(monday, dayIndex)).length;
      }
    });
    const iso = monday.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
    return {
      key: dateKey(monday),
      label: iso,
      values,
      total: Object.values(values).reduce((sum, value) => sum + value, 0)
    };
  });
}
