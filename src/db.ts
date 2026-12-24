import Dexie, { type EntityTable } from 'dexie';
import type { Activity, Entry, GoalChange, Settings } from './domain';

export class WeeklyStreaksDB extends Dexie {
  activities!: EntityTable<Activity, 'id'>;
  entries!: EntityTable<Entry, 'id'>;
  goalChanges!: EntityTable<GoalChange, 'id'>;
  settings!: EntityTable<Settings, 'id'>;

  constructor() {
    super('weeklystreaks');
    this.version(1).stores({
      activities: 'id, name, archivedAt',
      entries: 'id, activityId, occurredAt',
      goalChanges: 'id, activityId, effectiveWeek',
      settings: 'id'
    });
  }
}

export const db = new WeeklyStreaksDB();

export async function getSettings(): Promise<Settings | undefined> {
  return db.settings.get('settings');
}

export async function saveSettings(settings: Settings): Promise<void> {
  await db.settings.put(settings);
}
