import { useEffect, useMemo, useState } from 'react';
import { db, getSettings, saveSettings } from './db';
import {
  activityWeekCount,
  addDays,
  calculateStreak,
  dateKey,
  effectiveTarget,
  isWeekComplete,
  parseLocalDate,
  startOfWeek,
  validateBackup,
  weekKey,
  weekLabel,
  type Activity,
  type Backup,
  type Entry,
  type GoalChange,
  type Settings
} from './domain';

type Tab = 'start' | 'activities' | 'history' | 'report' | 'data';

const id = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random()}`;

function nextWeek(): string {
  return dateKey(addDays(startOfWeek(), 7));
}

export default function App() {
  const [settings, setSettings] = useState<Settings>();
  const [activities, setActivities] = useState<Activity[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [goalChanges, setGoalChanges] = useState<GoalChange[]>([]);
  const [tab, setTab] = useState<Tab>('start');
  const [loading, setLoading] = useState(true);

  async function reload() {
    setLoading(true);
    const [storedSettings, storedActivities, storedEntries, storedChanges] = await Promise.all([
      getSettings(), db.activities.toArray(), db.entries.toArray(), db.goalChanges.toArray()
    ]);
    setSettings(storedSettings);
    setActivities(storedActivities);
    setEntries(storedEntries);
    setGoalChanges(storedChanges);
    setLoading(false);
  }

  useEffect(() => { void reload(); }, []);

  if (loading) return <main className="loading">Wird geladen…</main>;
  if (!settings?.profileName.trim()) {
    return <ProfileSetup onSaved={async (profileName) => {
      const value: Settings = { id: 'settings', profileName, emailAddress: '' };
      await saveSettings(value);
      await reload();
    }} />;
  }

  return (
    <div className="app">
      <header><h1>WeeklyStreaks</h1><span>{settings.profileName}</span></header>
      <main>
        {tab === 'start' && <Dashboard activities={activities} entries={entries} changes={goalChanges} reload={reload} />}
        {tab === 'activities' && <Activities activities={activities} changes={goalChanges} reload={reload} />}
        {tab === 'history' && <History activities={activities} entries={entries} changes={goalChanges} />}
        {tab === 'report' && <Report settings={settings} activities={activities} entries={entries} changes={goalChanges} />}
        {tab === 'data' && <DataSettings settings={settings} reload={reload} />}
      </main>
      <nav aria-label="Hauptnavigation">
        <button className={tab === 'start' ? 'active' : ''} onClick={() => setTab('start')}>Woche</button>
        <button className={tab === 'activities' ? 'active' : ''} onClick={() => setTab('activities')}>Aktivitäten</button>
        <button className={tab === 'history' ? 'active' : ''} onClick={() => setTab('history')}>Historie</button>
        <button className={tab === 'report' ? 'active' : ''} onClick={() => setTab('report')}>Bericht</button>
        <button className={tab === 'data' ? 'active' : ''} onClick={() => setTab('data')}>Daten</button>
      </nav>
    </div>
  );
}

function ProfileSetup({ onSaved }: { onSaved: (name: string) => Promise<void> }) {
  const [name, setName] = useState('');
  return (
    <main className="setup">
      <h1>Willkommen bei WeeklyStreaks</h1>
      <p>Wie möchtest du genannt werden?</p>
      <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) void onSaved(name.trim()); }}>
        <label>Profilname (Pflichtfeld)
          <input value={name} onChange={(event) => setName(event.target.value)} required autoFocus />
        </label>
        <button className="primary" disabled={!name.trim()} type="submit">Loslegen</button>
      </form>
    </main>
  );
}

function Dashboard({ activities, entries, changes, reload }: {
  activities: Activity[]; entries: Entry[]; changes: GoalChange[]; reload: () => Promise<void>;
}) {
  const week = weekKey();
  const active = activities.filter((activity) => !activity.archivedAt);
  async function add(activity: Activity) {
    await db.entries.add({ id: id(), activityId: activity.id, occurredAt: new Date().toISOString(), createdAt: new Date().toISOString() });
    await reload();
  }
  async function undo(activity: Activity) {
    const candidates = entries.filter((entry) => entry.activityId === activity.id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    if (candidates[0]) await db.entries.delete(candidates[0].id);
    await reload();
  }
  return (
    <>
      <h2>Diese Woche · {weekLabel(new Date())}</h2>
      {active.length === 0 && <Empty text="Lege unter „Aktivitäten“ deine erste Aktivität an." />}
      <div className="cards">
        {active.map((activity) => {
          const count = activityWeekCount(activity.id, entries, week);
          const target = effectiveTarget(activity, changes, week);
          const streak = calculateStreak(activity, entries, changes);
          return (
            <article className="activity-card" key={activity.id} style={{ borderLeftColor: activity.color || '#2563eb' }}>
              <div className="activity-title"><span>{activity.emoji || '✓'}</span><h3>{activity.name}</h3></div>
              <div className="progress"><strong>{count}</strong> von {target} {count >= target ? '· erreicht' : ''}</div>
              <div className="stats">Aktuelle Serie: {streak.current} · Rekord: {streak.record}</div>
              <button className="primary add" onClick={() => void add(activity)}>+1 erledigt</button>
              <button className="text" disabled={!entries.some((entry) => entry.activityId === activity.id)} onClick={() => void undo(activity)}>Letzte Eingabe rückgängig</button>
            </article>
          );
        })}
      </div>
    </>
  );
}

function Activities({ activities, changes, reload }: { activities: Activity[]; changes: GoalChange[]; reload: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState(1);
  const [emoji, setEmoji] = useState('');
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    await db.activities.add({ id: id(), name: name.trim(), weeklyTarget: target, emoji: emoji || undefined, createdAt: new Date().toISOString() });
    setName(''); setTarget(1); setEmoji('');
    await reload();
  }
  async function update(activity: Activity, patch: Partial<Activity>) {
    await db.activities.update(activity.id, patch);
    await reload();
  }
  async function changeTarget(activity: Activity, next: number) {
    if (!Number.isFinite(next) || next < 1) return;
    await db.goalChanges.add({ id: id(), activityId: activity.id, effectiveWeek: nextWeek(), target: next });
    await reload();
  }
  async function remove(activity: Activity) {
    if (confirm(`„${activity.name}“ wirklich löschen? Einträge werden ebenfalls entfernt.`)) {
      await db.transaction('rw', db.activities, db.entries, db.goalChanges, async () => {
        await db.activities.delete(activity.id);
        await db.entries.where('activityId').equals(activity.id).delete();
        await db.goalChanges.where('activityId').equals(activity.id).delete();
      });
      await reload();
    }
  }
  return (
    <>
      <h2>Aktivitäten</h2>
      <form className="panel" onSubmit={create}>
        <h3>Neue Aktivität</h3>
        <div className="form-grid">
          <label>Name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label>Ziel pro Woche<input type="number" min={1} value={target} onChange={(event) => setTarget(Number(event.target.value))} /></label>
          <label>Emoji<input value={emoji} onChange={(event) => setEmoji(event.target.value)} placeholder="optional" /></label>
        </div>
        <button className="primary" type="submit">Anlegen</button>
      </form>
      {activities.map((activity) => (
        <article className="panel activity-edit" key={activity.id}>
          <input className="title-input" value={activity.name} onChange={(event) => void update(activity, { name: event.target.value })} />
          {activity.archivedAt && <span className="badge">Archiviert</span>}
          <label>Wochenziel ab nächster Woche
            <input type="number" min={1} defaultValue={effectiveTarget(activity, changes, nextWeek())} onBlur={(event) => void changeTarget(activity, Number(event.target.value))} />
          </label>
          <div className="actions">
            {activity.archivedAt
              ? <button onClick={() => void update(activity, { archivedAt: undefined })}>Wiederherstellen</button>
              : <button onClick={() => void update(activity, { archivedAt: new Date().toISOString() })}>Archivieren</button>}
            <button className="danger" onClick={() => void remove(activity)}>Löschen</button>
          </div>
        </article>
      ))}
    </>
  );
}

function weekOptions(): string[] {
  const options: string[] = [];
  let d = addDays(startOfWeek(), -7);
  for (let i = 0; i < 104; i += 1) { options.push(dateKey(d)); d = addDays(d, -7); }
  return options;
}

function History({ activities, entries, changes }: { activities: Activity[]; entries: Entry[]; changes: GoalChange[] }) {
  const [selected, setSelected] = useState(weekOptions()[0]);
  const key = selected;
  return (
    <>
      <h2>Wochenhistorie</h2>
      <label>Woche
        <select value={key} onChange={(event) => setSelected(event.target.value)}>
          {weekOptions().map((week) => <option key={week} value={week}>{weekLabel(parseLocalDate(week))}</option>)}
        </select>
      </label>
      {activities.map((activity) => {
        const count = activityWeekCount(activity.id, entries, key);
        const target = effectiveTarget(activity, changes, key);
        const streak = calculateStreak(activity, entries, changes);
        return (
          <article className="panel" key={activity.id}>
            <h3>{activity.emoji || '✓'} {activity.name} {activity.archivedAt ? '· archiviert' : ''}</h3>
            <p>Soll: {target} · Ist: {count} · {count >= target ? 'Erreicht' : 'Nicht erreicht'}</p>
            <p>Aktuelle Serie: {streak.current} · Rekord: {streak.record}</p>
          </article>
        );
      })}
    </>
  );
}

function Report({ settings, activities, entries, changes }: { settings: Settings; activities: Activity[]; entries: Entry[]; changes: GoalChange[] }) {
  const [selected, setSelected] = useState(weekOptions()[0]);
  const options = weekOptions();
  const text = useMemo(() => {
    const lines = [`Wochenbericht ${weekLabel(parseLocalDate(selected))}`, `Profil: ${settings.profileName}`, ''];
    activities.forEach((activity) => {
      const count = activityWeekCount(activity.id, entries, selected);
      const target = effectiveTarget(activity, changes, selected);
      const streak = calculateStreak(activity, entries, changes);
      lines.push(`${activity.name}: Soll ${target}, Ist ${count}, ${count >= target ? 'erreicht' : 'nicht erreicht'}, Serie ${streak.current}`);
    });
    return lines.join('\n');
  }, [activities, changes, entries, selected, settings.profileName]);
  const mail = () => {
    const subject = encodeURIComponent(`WeeklyStreaks – ${weekLabel(parseLocalDate(selected))}`);
    const body = encodeURIComponent(text);
    location.href = `mailto:${encodeURIComponent(settings.emailAddress)}?subject=${subject}&body=${body}`;
  };
  return (
    <>
      <h2>Wochenbericht</h2>
      <label>Kalenderwoche
        <select value={selected} onChange={(event) => setSelected(event.target.value)}>
          {options.map((week) => <option key={week} value={week}>{weekLabel(parseLocalDate(week))}</option>)}
        </select>
      </label>
      <pre className="report">{text}</pre>
      <button className="primary" onClick={mail} disabled={!settings.emailAddress}>Wochenbericht per E-Mail</button>
      {!settings.emailAddress && <p>E-Mail-Adresse unter „Daten“ hinterlegen.</p>}
    </>
  );
}

function DataSettings({ settings, reload }: { settings: Settings; reload: () => Promise<void> }) {
  const [profileName, setProfileName] = useState(settings.profileName);
  const [emailAddress, setEmailAddress] = useState(settings.emailAddress);
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!profileName.trim()) return;
    await saveSettings({ id: 'settings', profileName: profileName.trim(), emailAddress: emailAddress.trim() });
    await reload();
  }
  async function exportData() {
    const backup: Backup = {
      format: 'weeklystreaks', version: 1, exportedAt: new Date().toISOString(),
      settings: await getSettings() ?? settings,
      activities: await db.activities.toArray(), goalChanges: await db.goalChanges.toArray(), entries: await db.entries.toArray()
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url; link.download = `weeklystreaks-${dateKey(new Date())}.json`; link.click();
    URL.revokeObjectURL(url);
  }
  async function importData(file: File) {
    try {
      const backup: unknown = JSON.parse(await file.text());
      if (!validateBackup(backup)) throw new Error('Die Datei ist kein gültiges WeeklyStreaks-Backup.');
      if (!confirm('Möchtest du den vollständigen bisherigen Datenbestand durch diese Datei ersetzen?')) return;
      await db.transaction('rw', db.activities, db.entries, db.goalChanges, db.settings, async () => {
        await Promise.all([db.activities.clear(), db.entries.clear(), db.goalChanges.clear(), db.settings.clear()]);
        await db.activities.bulkAdd(backup.activities);
        await db.entries.bulkAdd(backup.entries);
        await db.goalChanges.bulkAdd(backup.goalChanges);
        await db.settings.add(backup.settings);
      });
      await reload();
      alert('Import abgeschlossen.');
    } catch (error) {
      alert(error instanceof Error ? error.message : 'Import fehlgeschlagen.');
    }
  }
  return (
    <>
      <h2>Einstellungen und Daten</h2>
      <form className="panel" onSubmit={save}>
        <label>Profilname (Pflichtfeld)<input value={profileName} onChange={(event) => setProfileName(event.target.value)} required /></label>
        <label>Zentrale E-Mail-Adresse<input type="email" value={emailAddress} onChange={(event) => setEmailAddress(event.target.value)} /></label>
        <button className="primary" type="submit">Speichern</button>
      </form>
      <section className="panel">
        <h3>Sicherung</h3>
        <button className="primary" onClick={() => void exportData()}>Alle Daten als JSON exportieren</button>
        <label className="file-button">JSON-Datei importieren
          <input type="file" accept="application/json,.json" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importData(file);
          }} />
        </label>
        <p>Ein Versand per E-Mail ist kein verifiziertes Backup. Daten liegen nur lokal in diesem Browser/Gerät.</p>
      </section>
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
