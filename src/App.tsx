import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  Archive,
  Bike,
  BookOpen,
  CalendarDays,
  Check,
  ChevronLeft,
  Database,
  Download,
  Flame,
  Footprints,
  HeartPulse,
  History as HistoryIcon,
  Home,
  ListChecks,
  Mail,
  Moon,
  Plus,
  Sparkles,
  Sun,
  Trash2,
  Trophy,
  Undo2,
  Upload
} from 'lucide-react';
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

const ACTIVITY_COLORS = ['#EF6A67', '#F2B84B', '#34B5A8', '#579BE8', '#8A72D7', '#66A95C', '#DB6A9A'];
const EMOJI_PICKER = Array.from({ length: 256 }, (_, index) => String.fromCodePoint(0x1f300 + index));

function activityIcon(name: string) {
  const normalized = name.toLowerCase();
  if (/lauf|run|rad|bike|cycling/.test(normalized)) return Bike;
  if (/geh|walk|hund|dog|gassi/.test(normalized)) return Footprints;
  if (/lern|lesen|buch|study/.test(normalized)) return BookOpen;
  if (/gesund|blut|herz|health/.test(normalized)) return HeartPulse;
  if (/aktiv|übung|sport|training/.test(normalized)) return ActivityIcon;
  return Sparkles;
}

function ProgressRing({
  count,
  target,
  color,
  size = 112,
  onIncrement
}: { count: number; target: number; color: string; size?: number; onIncrement?: () => void }) {
  const radius = 46;
  const circumference = 2 * Math.PI * radius;
  const progress = target > 0 ? Math.min(Math.max(count / target, 0), 1) : 0;
  const [holdProgress, setHoldProgress] = useState(0);
  const frame = useRef<number | null>(null);
  const startedAt = useRef(0);
  const completed = useRef(false);
  const holdClipId = useId().replace(/:/g, '');
  const holdId = `hold-${holdClipId}`;

  function stopHold() {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    const duration = startedAt.current ? performance.now() - startedAt.current : 0;
    if (!completed.current && duration >= 2000) {
      completed.current = true;
      onIncrement?.();
    }
    startedAt.current = 0;
    completed.current = false;
    setHoldProgress(0);
  }

  function startHold(event: React.PointerEvent<HTMLButtonElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    startedAt.current = performance.now();
    completed.current = false;
    const tick = (now: number) => {
      const elapsed = now - startedAt.current;
      const next = Math.min(elapsed / 2000, 1);
      setHoldProgress(next);
      if (next >= 1) {
        if (!completed.current) {
          completed.current = true;
          onIncrement?.();
        }
        frame.current = null;
        window.setTimeout(() => setHoldProgress(0), 180);
        return;
      }
      frame.current = requestAnimationFrame(tick);
    };
    frame.current = requestAnimationFrame(tick);
  }

  return (
    <div className="progress-ring" style={{ width: size, height: size, '--hold': `${holdProgress * 100}%` } as React.CSSProperties}>
      <svg viewBox="0 0 112 112" aria-hidden="true">
        <defs>
          <clipPath id={holdId}>
            <circle cx="56" cy="56" r="46" clipRule="evenodd" />
          </clipPath>
        </defs>
        <circle className="ring-track" cx="56" cy="56" r={radius} />
        {holdProgress > 0 && (
          <rect
            className="hold-fill"
            x="10"
            y={102 - 92 * holdProgress}
            width="92"
            height={92 * holdProgress}
            clipPath={`url(#${holdId})`}
          />
        )}
        <circle
          className="ring-value"
          cx="56"
          cy="56"
          r={radius}
          strokeLinecap={progress >= 1 ? 'butt' : 'round'}
          style={{ stroke: color, strokeDasharray: `${circumference}`, strokeDashoffset: `${circumference * (1 - progress)}` }}
        />
      </svg>
      <button
        className="ring-label"
        type="button"
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.preventDefault(); }}
        onContextMenu={(event) => event.preventDefault()}
        aria-label={`${count} von ${target}. Zwei Sekunden halten zum Erfassen`}
      >
        {count >= target && <Check size={18} strokeWidth={3} />}
        <strong>{count}</strong>
        <span>/ {target}</span>
      </button>
    </div>
  );
}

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
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('weeklystreaks-theme') === 'dark');
  const [detailActivityId, setDetailActivityId] = useState<string | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light';
    localStorage.setItem('weeklystreaks-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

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

  if (detailActivityId) {
    const activity = activities.find((item) => item.id === detailActivityId);
    if (activity) return <ActivityDetail activity={activity} entries={entries} changes={goalChanges} reload={reload} onBack={() => setDetailActivityId(null)} />;
  }

  return (
    <div className="app">
      <header className="app-header">
        <div>
          <h1>Weekly Streaks {settings.profileName}</h1>
        </div>
        <button className="icon-button" type="button" onClick={() => setDarkMode((value) => !value)} aria-label={darkMode ? 'Helles Design aktivieren' : 'Dunkles Design aktivieren'}>
          {darkMode ? <Sun size={20} /> : <Moon size={20} />}
        </button>
      </header>
      <main className="app-main">
        {tab === 'start' && <Dashboard activities={activities} entries={entries} changes={goalChanges} reload={reload} onOpenActivity={setDetailActivityId} />}
        {tab === 'activities' && <Activities activities={activities} changes={goalChanges} reload={reload} />}
        {tab === 'history' && <History activities={activities} entries={entries} changes={goalChanges} />}
        {tab === 'report' && <Report settings={settings} activities={activities} entries={entries} changes={goalChanges} />}
        {tab === 'data' && <DataSettings settings={settings} reload={reload} />}
      </main>
      <nav className="bottom-nav" aria-label="Hauptnavigation">
        {([
          ['start', 'Woche', Home],
          ['activities', 'Aktivitäten', ListChecks],
          ['history', 'Historie', HistoryIcon],
          ['report', 'Bericht', Mail],
          ['data', 'Daten', Database]
        ] as const).map(([value, label, Icon]) => (
          <button key={value} className={tab === value ? 'active' : ''} onClick={() => setTab(value)} aria-current={tab === value ? 'page' : undefined}>
            <Icon size={21} strokeWidth={tab === value ? 2.6 : 2} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

function ProfileSetup({ onSaved }: { onSaved: (name: string) => Promise<void> }) {
  const [name, setName] = useState('');
  return (
    <main className="setup">
      <div className="setup-content">
        <div className="setup-brand">
          <div className="setup-mark"><Flame size={40} fill="currentColor" /></div>
          <div>
            <p>WeeklyStreaks</p>
            <span>Wöchentliche Ziele. Sichtbare Fortschritte.</span>
          </div>
        </div>
        <div className="setup-copy">
          <h1>Kleine Schritte.<br />Starke Serien.</h1>
          <p>Plane persönliche Aktivitäten, erfasse jede Erledigung und halte deine Wochenziele in Bewegung.</p>
        </div>
        <form onSubmit={(event) => { event.preventDefault(); if (name.trim()) void onSaved(name.trim()); }}>
          <label htmlFor="profile-name">Wie dürfen wir dich nennen?</label>
          <input id="profile-name" value={name} onChange={(event) => setName(event.target.value)} required autoFocus placeholder="Dein Name" />
          <button className="primary wide" disabled={!name.trim()} type="submit">Weiter</button>
        </form>
      </div>
    </main>
  );
}

function Dashboard({ activities, entries, changes, reload, onOpenActivity }: {
  activities: Activity[]; entries: Entry[]; changes: GoalChange[]; reload: () => Promise<void>; onOpenActivity: (id: string) => void;
}) {
  const week = weekKey();
  const monday = startOfWeek();
  const mondayLabel = `${String(monday.getDate()).padStart(2, '0')}.${String(monday.getMonth() + 1).padStart(2, '0')}.${monday.getFullYear()}`;
  const active = activities.filter((activity) => !activity.archivedAt);
  const [celebrating, setCelebrating] = useState<string | null>(null);
  async function add(activity: Activity) {
    const today = dateKey(new Date());
    const alreadyDone = entries.some((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === today);
    if (alreadyDone) return;
    await db.entries.add({ id: id(), activityId: activity.id, occurredAt: new Date().toISOString(), createdAt: new Date().toISOString() });
    await reload();
    setCelebrating(activity.id);
    window.setTimeout(() => setCelebrating((value) => value === activity.id ? null : value), 900);
  }
  async function undo(activity: Activity) {
    const candidates = entries.filter((entry) => entry.activityId === activity.id).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    if (candidates[0]) await db.entries.delete(candidates[0].id);
    await reload();
  }
  return (
    <>
      <section className="week-heading">
        <div>
          <span className="section-kicker"><CalendarDays size={15} /> {weekLabel(new Date())}</span>
          <h2>Woche vom {mondayLabel}</h2>
        </div>
        <div className="week-flame" aria-label="Aktive Serien">
          <Flame size={24} fill="currentColor" />
          <strong>{active.reduce((best, activity) => Math.max(best, calculateStreak(activity, entries, changes).current), 0)}</strong>
        </div>
      </section>
      {active.length === 0 && <Empty text="Lege unter „Aktivitäten“ deine erste Aktivität an." />}
      <div className="activity-grid">
        {active.map((activity) => {
          const count = activityWeekCount(activity.id, entries, week);
          const target = effectiveTarget(activity, changes, week);
          const streak = calculateStreak(activity, entries, changes);
          const color = activity.color || ACTIVITY_COLORS[active.indexOf(activity) % ACTIVITY_COLORS.length];
          const Icon = activityIcon(activity.name);
          return (
            <article className={`activity-card ${celebrating === activity.id ? 'celebrating' : ''}`} key={activity.id} style={{ '--activity': color } as React.CSSProperties}>
              <div className="activity-card-top">
                <button className="activity-symbol" type="button" onClick={() => onOpenActivity(activity.id)} aria-label={`${activity.name} öffnen`}>
                  <Icon size={27} strokeWidth={2.2} />
                </button>
                {activity.emoji && <span className="activity-emoji" aria-hidden="true">{activity.emoji}</span>}
              </div>
              <ProgressRing count={count} target={target} color={color} onIncrement={() => void add(activity)} />
              <h3>{activity.name}</h3>
              <div className="streak-row">
                <span><Flame size={17} fill="currentColor" /> {streak.current} Serie</span>
                <span><Trophy size={16} /> {streak.record} Rekord</span>
              </div>
              <button className="undo-button" disabled={!entries.some((entry) => entry.activityId === activity.id)} onClick={() => void undo(activity)} aria-label="Letzte Eingabe rückgängig"><Undo2 size={15} /></button>
            </article>
          );
        })}
      </div>
    </>
  );
}

function ActivityDetail({ activity, entries, reload, onBack, changes }: {
  activity: Activity; entries: Entry[]; reload: () => Promise<void>; onBack: () => void; changes: GoalChange[];
}) {
  const weekStart = startOfWeek();
  const days = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const labels = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

  async function toggleDay(day: Date) {
    const key = dateKey(day);
    const matching = entries.filter((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === key);
    if (matching.length) {
      await db.entries.bulkDelete(matching.map((entry) => entry.id));
    } else {
      const at = new Date(day);
      at.setHours(12, 0, 0, 0);
      await db.entries.add({
        id: id(),
        activityId: activity.id,
        occurredAt: at.toISOString(),
        createdAt: new Date().toISOString()
      });
    }
    await reload();
  }

  return (
    <div className="detail-page">
      <header className="detail-header">
        <button type="button" onClick={onBack} aria-label="Zurück zur Woche"><ChevronLeft size={24} /></button>
        <div><span>{weekLabel(new Date())}</span><h1>{activity.name}</h1></div>
      </header>
      <main>
        <section className="detail-summary">
          <div className="detail-icon">{activity.emoji || <Sparkles size={27} />}</div>
          <p>Aktuelle Woche</p>
          <strong>{activityWeekCount(activity.id, entries, weekKey())} / {effectiveTarget(activity, changes, weekKey())}</strong>
        </section>
        <section className="day-list" aria-label="Erledigungen nach Wochentag">
          {days.map((day, index) => {
            const key = dateKey(day);
            const matching = entries.filter((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === key);
            const entry = matching[0];
            const time = entry
              ? new Date(entry.occurredAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
              : null;
            return (
              <button type="button" key={key} className={matching.length ? 'done' : ''} onClick={() => void toggleDay(day)} aria-pressed={matching.length > 0}>
                <span className="day-circle">{matching.length ? <Check size={21} strokeWidth={3} /> : labels[index]}</span>
                <span className="day-name">{labels[index]}</span>
                <span className="day-time">{time ? `Erledigt um ${time}` : 'Nicht erledigt'}</span>
                <span className="toggle-copy">{matching.length ? 'Tippen zum Entfernen' : 'Tippen zum Erfassen'}</span>
              </button>
            );
          })}
        </section>
      </main>
    </div>
  );
}

function Activities({ activities, changes, reload }: { activities: Activity[]; changes: GoalChange[]; reload: () => Promise<void> }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState(1);
  const [emoji, setEmoji] = useState('');
  const [color, setColor] = useState(ACTIVITY_COLORS[0]);
  const [pickerOpen, setPickerOpen] = useState(false);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    await db.activities.add({ id: id(), name: name.trim(), weeklyTarget: target, emoji: emoji || undefined, color, createdAt: new Date().toISOString() });
    setName(''); setTarget(1); setEmoji(''); setColor(ACTIVITY_COLORS[(activities.length + 1) % ACTIVITY_COLORS.length]);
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
      <div className="page-heading"><span className="section-kicker"><ListChecks size={15} /> Verwaltung</span><h2>Aktivitäten</h2></div>
      <form className="surface-card create-card" onSubmit={create}>
        <div className="card-heading"><div className="heading-icon"><Plus size={21} /></div><h3>Neue Aktivität</h3></div>
        <div className="form-grid">
          <label>Name<input value={name} onChange={(event) => setName(event.target.value)} required /></label>
          <label>Ziel pro Woche<input type="number" min={1} value={target} onChange={(event) => setTarget(Number(event.target.value))} /></label>
          <div className="icon-field">
            <span>Icon</span>
            <button type="button" className="icon-picker-button" onClick={() => setPickerOpen((open) => !open)} aria-expanded={pickerOpen}>
              <span>{emoji || '✨'}</span><small>{pickerOpen ? 'Schließen' : 'Auswählen'}</small>
            </button>
          </div>
        </div>
        {pickerOpen && (
          <div className="emoji-picker" role="dialog" aria-label="Icon auswählen">
            <div className="emoji-picker-grid">
              {EMOJI_PICKER.map((option, index) => (
                <button type="button" key={`${option}-${index}`} onClick={() => { setEmoji(option); setPickerOpen(false); }} aria-label={`Icon ${option}`}>
                  {option}
                </button>
              ))}
            </div>
          </div>
        )}
        <fieldset className="color-picker">
          <legend>Aktivitätsfarbe</legend>
          {ACTIVITY_COLORS.map((option) => (
            <button key={option} type="button" className={color === option ? 'selected' : ''} style={{ background: option }} onClick={() => setColor(option)} aria-label={`Farbe ${option}`} aria-pressed={color === option}>
              {color === option && <Check size={16} />}
            </button>
          ))}
        </fieldset>
        <button className="primary wide" type="submit">Anlegen</button>
      </form>
      <div className="management-list">
        {activities.map((activity) => {
          const Icon = activityIcon(activity.name);
          return (
            <article className="surface-card activity-edit" key={activity.id}>
              <div className="edit-summary">
                <div className="edit-icon" style={{ background: `${activity.color || ACTIVITY_COLORS[0]}22`, color: activity.color || ACTIVITY_COLORS[0] }}><Icon size={22} /></div>
                <input className="title-input" value={activity.name} onChange={(event) => void update(activity, { name: event.target.value })} aria-label="Aktivitätsname" />
                {activity.archivedAt && <span className="badge">Archiviert</span>}
              </div>
              <label>Wochenziel ab nächster Woche
                <input type="number" min={1} defaultValue={effectiveTarget(activity, changes, nextWeek())} onBlur={(event) => void changeTarget(activity, Number(event.target.value))} />
              </label>
              <div className="actions">
                {activity.archivedAt
                  ? <button onClick={() => void update(activity, { archivedAt: undefined })}><Archive size={16} /> Wiederherstellen</button>
                  : <button onClick={() => void update(activity, { archivedAt: new Date().toISOString() })}><Archive size={16} /> Archivieren</button>}
                <button className="danger" onClick={() => void remove(activity)}><Trash2 size={16} /> Löschen</button>
              </div>
            </article>
          );
        })}
      </div>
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
      <div className="page-heading"><span className="section-kicker"><HistoryIcon size={15} /> Rückblick</span><h2>Wochenhistorie</h2></div>
      <label className="picker-label">Woche
        <select value={key} onChange={(event) => setSelected(event.target.value)}>
          {weekOptions().map((week) => <option key={week} value={week}>{weekLabel(parseLocalDate(week))}</option>)}
        </select>
      </label>
      <div className="summary-list">
        {activities.map((activity) => {
          const count = activityWeekCount(activity.id, entries, key);
          const target = effectiveTarget(activity, changes, key);
          const streak = calculateStreak(activity, entries, changes);
          const Icon = activityIcon(activity.name);
          const reached = count >= target;
          return (
            <article className="surface-card summary-row" key={activity.id}>
              <div className="edit-icon" style={{ background: `${activity.color || '#579BE8'}22`, color: activity.color || '#579BE8' }}><Icon size={22} /></div>
              <div className="summary-name"><h3>{activity.name}</h3><span>{activity.archivedAt ? 'Archiviert' : reached ? 'Erreicht' : 'Nicht erreicht'}</span></div>
              <div className="summary-count"><strong>{count}</strong><span>/ {target}</span></div>
              <div className="summary-streak"><Flame size={15} fill="currentColor" /> {streak.current}</div>
            </article>
          );
        })}
      </div>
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
      <div className="page-heading"><span className="section-kicker"><Mail size={15} /> Teilen</span><h2>Wochenbericht</h2></div>
      <label className="picker-label">Kalenderwoche
        <select value={selected} onChange={(event) => setSelected(event.target.value)}>
          {options.map((week) => <option key={week} value={week}>{weekLabel(parseLocalDate(week))}</option>)}
        </select>
      </label>
      <section className="surface-card report-card">
        <div className="report-accent"><Mail size={24} /></div>
        <pre className="report">{text}</pre>
        <button className="primary wide" onClick={mail} disabled={!settings.emailAddress}><Mail size={18} /> Wochenbericht per E-Mail</button>
        {!settings.emailAddress && <p className="hint">E-Mail-Adresse unter „Daten“ hinterlegen.</p>}
      </section>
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
      <div className="page-heading"><span className="section-kicker"><Database size={15} /> Sicherung</span><h2>Daten</h2></div>
      <form className="surface-card settings-card" onSubmit={save}>
        <div className="card-heading"><div className="heading-icon"><Sparkles size={21} /></div><h3>Persönliche Angaben</h3></div>
        <label>Profilname (Pflichtfeld)<input value={profileName} onChange={(event) => setProfileName(event.target.value)} required /></label>
        <label>Zentrale E-Mail-Adresse<input type="email" value={emailAddress} onChange={(event) => setEmailAddress(event.target.value)} /></label>
        <button className="primary wide" type="submit">Speichern</button>
      </form>
      <section className="surface-card backup-card">
        <div className="card-heading"><div className="heading-icon"><Database size={21} /></div><h3>Sicherung</h3></div>
        <button className="primary wide" onClick={() => void exportData()}><Download size={18} /> Alle Daten als JSON exportieren</button>
        <label className="file-button"><Upload size={18} /> JSON-Datei importieren
          <input type="file" accept="application/json,.json" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importData(file);
          }} />
        </label>
        <p className="hint">Ein Versand per E-Mail ist kein verifiziertes Backup. Daten liegen nur lokal in diesem Browser/Gerät.</p>
      </section>
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
