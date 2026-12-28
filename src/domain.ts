export interface Activity {
  id: string;
  name: string;
  weeklyTarget: number;
  emoji?: string;
  color?: string;
  createdAt: string;
  archivedAt?: string;
}

export interface GoalChange {
  id: string;
  activityId: string;
  effectiveWeek: string;
  target: number;
}

export interface Entry {
  id: string;
  activityId: string;
  occurredAt: string;
  createdAt: string;
}

export interface Settings {
  id: 'settings';
  profileName: string;
  emailAddress: string;
}

export interface Backup {
  format: 'weeklystreaks';
  version: 1;
  exportedAt: string;
  settings: Settings;
  activities: Activity[];
  goalChanges: GoalChange[];
  entries: Entry[];
}

export const pad = (n: number) => String(n).padStart(2, '0');

export function dateKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function parseLocalDate(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year, month - 1, day, 0, 0, 0, 0);
}

export function startOfWeek(date = new Date()): Date {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12);
  const day = d.getDay();
  d.setDate(d.getDate() - (day === 0 ? 6 : day - 1));
  return d;
}

export function addDays(date: Date, days: number): Date {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function isoWeek(date: Date): { year: number; week: number } {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  const year = d.getUTCFullYear();
  const yearStart = new Date(Date.UTC(year, 0, 1));
  const week = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return { year, week };
}

export function weekLabel(date: Date): string {
  const { year, week } = isoWeek(date);
  return `${year}-KW${pad(week)}`;
}

export function weekKey(date = new Date()): string {
  return dateKey(startOfWeek(date));
}

export function entriesForWeek(entries: Entry[], week: string): Entry[] {
  const start = week;
  const end = dateKey(addDays(parseLocalDate(week), 7));
  return entries.filter((entry) => {
    const key = dateKey(new Date(entry.occurredAt));
    return key >= start && key < end;
  });
}

export function effectiveTarget(activity: Activity, changes: GoalChange[], week: string): number {
  const applicable = changes
    .filter((change) => change.activityId === activity.id && change.effectiveWeek <= week)
    .sort((a, b) => b.effectiveWeek.localeCompare(a.effectiveWeek));
  return applicable[0]?.target ?? activity.weeklyTarget;
}

export function isWeekComplete(week: string, now = new Date()): boolean {
  return addDays(parseLocalDate(week), 7) <= startOfWeek(now);
}

export function activityWeekCount(activityId: string, entries: Entry[], week: string): number {
  const inWeek = entriesForWeek(entries.filter((entry) => entry.activityId === activityId), week);
  return new Set(inWeek.map((entry) => dateKey(new Date(entry.occurredAt)))).size;
}

export function calculateStreak(
  activity: Activity,
  entries: Entry[],
  changes: GoalChange[],
  now = new Date()
): { current: number; record: number } {
  const createdWeek = weekKey(new Date(activity.createdAt));
  const currentWeek = weekKey(now);
  let cursor = startOfWeek(now);
  const values: { week: string; success: boolean; complete: boolean }[] = [];
  while (dateKey(cursor) >= createdWeek) {
    const key = dateKey(cursor);
    const complete = isWeekComplete(key, now);
    const count = activityWeekCount(activity.id, entries, key);
    const target = effectiveTarget(activity, changes, key);
    values.push({ week: key, success: count >= target, complete });
    cursor = addDays(cursor, -7);
  }
  values.reverse();

  let record = 0;
  let run = 0;
  for (const value of values) {
    if (!value.complete) continue;
    if (value.success) {
      run += 1;
      record = Math.max(record, run);
    } else {
      run = 0;
    }
  }

  let current = 0;
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const value = values[i];
    if (value.week === currentWeek) {
      if (value.success) current += 1;
      continue;
    }
    if (value.complete && value.success) current += 1;
    else if (value.complete) break;
  }
  return { current, record };
}

export function validateBackup(value: unknown): value is Backup {
  if (!value || typeof value !== 'object') return false;
  const backup = value as Partial<Backup>;
  return backup.format === 'weeklystreaks'
    && backup.version === 1
    && Array.isArray(backup.activities)
    && Array.isArray(backup.goalChanges)
    && Array.isArray(backup.entries)
    && !!backup.settings
    && typeof backup.settings.profileName === 'string';
}
