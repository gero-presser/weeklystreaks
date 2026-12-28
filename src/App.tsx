import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Activity as ActivityIcon,
  Archive,
  BarChart3,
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
  Home,
  GripVertical,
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
import { currentWeekStats, sevenWeekStats } from './stats';
import { COMPLETION_HOLD_MS, isGoalReached, ringDash } from './ring';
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

type Tab = 'start' | 'activities' | 'stats' | 'report' | 'data';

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
  onIncrement,
  doneToday = false
}: { count: number; target: number; color: string; size?: number; onIncrement?: () => void; doneToday?: boolean }) {
  const radius = 46;
  const opticalCount = Math.min(Math.max(count, 0), Math.max(target, 0));
  const ring = ringDash(opticalCount, target);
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
    if (!completed.current && duration >= COMPLETION_HOLD_MS) {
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
      const next = Math.min(elapsed / COMPLETION_HOLD_MS, 1);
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
    <div
      className={`progress-ring ${doneToday ? 'today-completed' : ''} ${holdProgress > 0 ? 'holding' : ''}`}
      style={{ width: size, height: size, '--hold': `${holdProgress * 100}%` } as React.CSSProperties}
    >
      <svg viewBox="0 0 112 112" aria-hidden="true">
        <defs>
          <clipPath id={holdId}>
            <circle cx="56" cy="56" r="46" clipRule="evenodd" />
          </clipPath>
        </defs>
        <circle className="ring-track" cx="56" cy="56" r={radius} pathLength="100" />
        {holdProgress > 0 && (
          <>
            <rect
              className="hold-fill"
              x="10"
              y={102 - 92 * holdProgress}
              width="92"
              height={92 * holdProgress}
              clipPath={`url(#${holdId})`}
            />
            <circle
              className="hold-progress"
              cx="56"
              cy="56"
              r={radius}
              pathLength="100"
              style={{ strokeDasharray: `${holdProgress * 100} 100`, strokeDashoffset: 0 }}
            />
          </>
        )}
        {ring.complete ? (
          <circle className="ring-value ring-value-complete" cx="56" cy="56" r={radius} style={{ stroke: color }} />
        ) : ring.progress > 0 ? (
          <circle
            className="ring-value"
            cx="56"
            cy="56"
            r={radius}
            pathLength="100"
            strokeLinecap="round"
            style={{ stroke: color, strokeDasharray: ring.dashArray, strokeDashoffset: ring.dashOffset }}
          />
        ) : null}
      </svg>
      <button
        className="ring-label"
        type="button"
        onPointerDown={startHold}
        onPointerUp={stopHold}
        onPointerCancel={stopHold}
        onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') event.preventDefault(); }}
        onContextMenu={(event) => event.preventDefault()}
        aria-label={`${count} von ${target}. Dreiviertelsekunde halten zum Erfassen`}
      >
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
        {tab === 'stats' && <Stats activities={activities} entries={entries} changes={goalChanges} />}
        {tab === 'report' && <Report settings={settings} activities={activities} entries={entries} changes={goalChanges} />}
        {tab === 'data' && <DataSettings settings={settings} reload={reload} />}
      </main>
      <nav className="bottom-nav" aria-label="Hauptnavigation">
        {([
          ['start', 'Woche', Home],
          ['activities', 'Aktivitäten', ListChecks],
          ['stats', 'Stats', BarChart3],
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
  const activeBase = activities.filter((activity) => !activity.archivedAt);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [activityOrder, setActivityOrder] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem('weeklystreaks-order') || '[]') as string[]; } catch { return []; }
  });
  const active = [...activeBase].sort((a, b) => {
    const ai = activityOrder.indexOf(a.id);
    const bi = activityOrder.indexOf(b.id);
    if (ai === -1 && bi === -1) return 0;
    if (ai === -1) return 1;
    if (bi === -1) return -1;
    return ai - bi;
  });
  const overallCount = active.reduce((sum, item) => sum + activityWeekCount(item.id, entries, week), 0);
  const overallTarget = active.reduce((sum, item) => sum + effectiveTarget(item, changes, week), 0);
  const overallProgress = overallTarget > 0 ? Math.min(overallCount / overallTarget, 1) : 0;
  const sunday = addDays(monday, 6);
  const rangeEnd = `${String(sunday.getDate()).padStart(2, '0')}.${String(sunday.getMonth() + 1).padStart(2, '0')}.${sunday.getFullYear()}`;
  const remainingDays = (7 - ((new Date().getDay() + 6) % 7)) % 7 || 7;
  function persistOrder(next: string[]) {
    setActivityOrder(next);
    localStorage.setItem('weeklystreaks-order', JSON.stringify(next));
  }
  function dropActivity(activityId: string) {
    if (!draggedId || draggedId === activityId) return;
    const ids = active.map((activity) => activity.id);
    ids.splice(ids.indexOf(draggedId), 1);
    ids.splice(ids.indexOf(activityId), 0, draggedId);
    persistOrder(ids);
    setDraggedId(null);
  }
  const [celebrating, setCelebrating] = useState<string | null>(null);
  const [completionFeedback, setCompletionFeedback] = useState<string | null>(null);
  async function add(activity: Activity) {
    const today = dateKey(new Date());
    const alreadyDone = entries.some((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === today);
    if (alreadyDone) return;
    const week = weekKey();
    const count = activityWeekCount(activity.id, entries, week);
    const target = effectiveTarget(activity, changes, week);
    const firstReached = count < target && count + 1 >= target;
    await db.entries.add({ id: id(), activityId: activity.id, occurredAt: new Date().toISOString(), createdAt: new Date().toISOString() });
    await reload();
    if ('vibrate' in navigator) navigator.vibrate([18, 35, 18]);
    setCompletionFeedback(activity.id);
    window.setTimeout(() => setCompletionFeedback((value) => value === activity.id ? null : value), 850);
    if (firstReached) {
      setCelebrating(activity.id);
      window.setTimeout(() => setCelebrating((value) => value === activity.id ? null : value), 1100);
    }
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
          <p className="week-range">{mondayLabel}–{rangeEnd} · {remainingDays} Tage bis Sonntag</p>
        </div>
        <div className="week-overview" aria-label={`Gesamtfortschritt ${overallCount} von ${overallTarget}`}>
          <div className="week-overview-ring" style={{ '--overall': `${overallProgress * 360}deg` } as React.CSSProperties}><strong>{overallCount}/{overallTarget}</strong></div>
          <span>Gesamt</span>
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
          const reached = isGoalReached(count, target);
          const doneToday = entries.some((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === dateKey(new Date()));
          const weekStart = startOfWeek();
          const dayMarkers = Array.from({ length: 7 }, (_, dayIndex) =>
            entries.some((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === dateKey(addDays(weekStart, dayIndex)))
          );
          return (
            <article
              draggable
              onDragStart={(event) => {
                setDraggedId(activity.id);
                event.dataTransfer.effectAllowed = 'move';
              }}
              onDragEnd={() => setDraggedId(null)}
              onDragOver={(event) => event.preventDefault()}
              onDrop={() => dropActivity(activity.id)}
              onClick={(event) => {
                const element = event.target as HTMLElement;
                if (!element.closest('button, [role="button"], .ring-label')) onOpenActivity(activity.id);
              }}
              className={`activity-card ${reached ? 'goal-reached' : ''} ${celebrating === activity.id ? 'goal-celebration' : ''} ${completionFeedback === activity.id ? 'completion-feedback' : ''}`}
              key={activity.id}
              style={{ '--activity': color } as React.CSSProperties}
            >
              <div className="activity-card-top">
                <div className="activity-card-icon" aria-hidden="true">
                  {activity.emoji
                    ? <span className="activity-emoji">{activity.emoji}</span>
                    : <Icon size={22} strokeWidth={2.2} />}
                </div>
                {reached && <div className="success-symbol" aria-label="Wochenziel erreicht"><Check size={13} strokeWidth={3} /></div>}
              </div>
              <button
                type="button"
                className="card-order-controls"
                aria-label={`${activity.name} verschieben`}
                title="Ziehen zum Verschieben"
                onClick={(event) => event.stopPropagation()}
              >
                <GripVertical size={22} />
              </button>
              <ProgressRing count={count} target={target} color={color} onIncrement={() => void add(activity)} doneToday={doneToday} />
              <h3>{activity.name}</h3>
              <div className="day-markers" aria-label="Erledigungen diese Woche">
                {dayMarkers.map((done, index) => <span key={index} className={done ? 'done' : ''}>{['M','D','M','D','F','S','S'][index]}</span>)}
              </div>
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
          <div><p>Aktuelle Woche</p><strong>{activityWeekCount(activity.id, entries, weekKey())} / {effectiveTarget(activity, changes, weekKey())}</strong></div>
          <div className="detail-progress" style={{ '--detail-progress': `${Math.min(activityWeekCount(activity.id, entries, weekKey()) / effectiveTarget(activity, changes, weekKey()), 1) * 360}deg` } as React.CSSProperties} />
        </section>
        <section className="detail-section">
          <div className="detail-section-heading"><h2>Diese Woche</h2><span>Tippen zum Korrigieren</span></div>
          <div className="day-list" aria-label="Erledigungen nach Wochentag">
            {days.map((day, index) => {
              const key = dateKey(day);
              const matching = entries.filter((entry) => entry.activityId === activity.id && dateKey(new Date(entry.occurredAt)) === key);
              const entry = matching[0];
              const time = entry ? new Date(entry.occurredAt).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : null;
              return (
                <button type="button" key={key} className={matching.length ? 'done' : ''} onClick={() => void toggleDay(day)} aria-pressed={matching.length > 0}>
                  <span className="day-circle">{matching.length ? <Check size={21} strokeWidth={3} /> : labels[index]}</span>
                  <span className="day-name">{labels[index]}</span>
                  <span className="day-time">{time ? `Erledigt um ${time}` : 'Nicht erledigt'}</span>
                  <span className="toggle-copy">{matching.length ? 'Entfernen' : 'Erfassen'}</span>
                </button>
              );
            })}
          </div>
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

function reportWeekOptions(): string[] {
  return [dateKey(startOfWeek()), ...weekOptions()];
}

function Stats({ activities, entries, changes }: { activities: Activity[]; entries: Entry[]; changes: GoalChange[] }) {
  const visibleActivities = activities.filter((activity) => !activity.archivedAt);
  const dayStats = currentWeekStats(visibleActivities, entries);
  const weekStats = sevenWeekStats(visibleActivities, entries);
  const dayMaximum = Math.max(visibleActivities.length, 1);
  const weekMaximum = Math.max(...weekStats.map((week) => week.total), 1);

  function ChartLegend() {
    return (
      <div className="chart-legend">
        {visibleActivities.map((activity, index) => (
          <span key={activity.id}><i style={{ background: activity.color || ACTIVITY_COLORS[index % ACTIVITY_COLORS.length] }} />{activity.name}</span>
        ))}
      </div>
    );
  }

  return (
    <div className="stats-page">
      <div className="page-heading"><span className="section-kicker"><BarChart3 size={15} /> Auswertung</span><h2>Stats</h2></div>

      <section className="stats-card">
        <div className="stats-card-heading">
          <div><span>Aktuelle Woche</span><h3>7 Tage</h3></div>
          <strong>{dayStats.reduce((sum, day) => sum + day.total, 0)} Erledigungen</strong>
        </div>
        <div className="day-chart" role="img" aria-label="Erledigte Aktivitäten pro Wochentag">
          {dayStats.map((day) => (
            <div className="day-chart-column" key={day.key}>
              <span className="chart-value">{day.total}</span>
              <div className="stacked-bar" style={{ height: `${day.total ? Math.max((day.total / dayMaximum) * 100, 12) : 4}%` }}>
                {visibleActivities.map((activity, index) => day.values[activity.id] > 0
                  ? <i key={activity.id} style={{ background: activity.color || ACTIVITY_COLORS[index % ACTIVITY_COLORS.length], flex: day.values[activity.id] }} />
                  : null)}
              </div>
              <span className="chart-label">{day.label}</span>
            </div>
          ))}
        </div>
        <ChartLegend />
        <p className="chart-explanation"><strong>So lesen:</strong> Jeder farbige Abschnitt steht für eine heute bzw. an diesem Tag erledigte Aktivität. Die Zahl über dem Balken zeigt die Summe aller Tageserledigungen.</p>
      </section>

      <section className="stats-card">
        <div className="stats-card-heading">
          <div><span>Entwicklung</span><h3>Letzte 7 Wochen</h3></div>
          <strong>{weekStats.reduce((sum, week) => sum + week.total, 0)} gesamt</strong>
        </div>
        <div className="week-chart" role="img" aria-label="Erledigungen der letzten sieben Wochen">
          {weekStats.map((week) => (
            <div className="week-chart-column" key={week.key}>
              <span className="chart-value">{week.total}</span>
              <div className="stacked-bar" style={{ height: `${week.total ? Math.max((week.total / weekMaximum) * 100, 8) : 4}%` }}>
                {visibleActivities.map((activity, index) => week.values[activity.id] > 0
                  ? <i key={activity.id} style={{ background: activity.color || ACTIVITY_COLORS[index % ACTIVITY_COLORS.length], flex: week.values[activity.id] }} />
                  : null)}
              </div>
              <span className="chart-label">{week.label}</span>
            </div>
          ))}
        </div>
        <ChartLegend />
        <p className="chart-explanation"><strong>So lesen:</strong> Jeder Balken summiert alle 7 Tage einer Woche und alle gewählten Aktivitätsabschnitte. Höher bedeutet mehr Erledigungen in dieser Woche.</p>
      </section>
      <section className="stats-card streak-matrix-card">
        <div className="stats-card-heading">
          <div><span>Erfolgsverlauf</span><h3>Erreichte Wochen</h3></div>
        </div>
        <div className="streak-matrix">
          {visibleActivities.map((activity) => (
            <div className="streak-matrix-row" key={activity.id}>
              <strong>{activity.name}</strong>
              <div>
                {weekStats.map((week) => {
                  const target = effectiveTarget(activity, changes, week.key);
                  const reached = (week.values[activity.id] || 0) >= target;
                  return <span key={week.key} className={reached ? 'reached' : ''} title={`${week.label}: ${reached ? 'Ziel erreicht' : 'Ziel nicht erreicht'}`}>{reached ? <Check size={12} /> : ''}</span>;
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="chart-explanation"><strong>So lesen:</strong> Jede Markierung steht für eine der letzten sieben Wochen. Gefüllt bedeutet, dass das Wochenziel dieser Aktivität erreicht wurde.</p>
      </section>
    </div>
  );
}

function Report({ settings, activities, entries, changes }: { settings: Settings; activities: Activity[]; entries: Entry[]; changes: GoalChange[] }) {
  const [selected, setSelected] = useState(dateKey(startOfWeek()));
  const options = reportWeekOptions();
  const text = useMemo(() => {
    const lines = [`Bericht ${weekLabel(parseLocalDate(selected))}`, `Profil: ${settings.profileName}`, ''];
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
      <div className="page-heading"><span className="section-kicker"><Mail size={15} /> Teilen</span><h2>Bericht</h2></div>
      <label className="picker-label">Kalenderwoche
        <select value={selected} onChange={(event) => setSelected(event.target.value)}>
          {options.map((week) => <option key={week} value={week}>{weekLabel(parseLocalDate(week))}</option>)}
        </select>
      </label>
      <section className="surface-card report-card">
        <pre className="report">{text}</pre>
        <button className="primary report-mail-button" onClick={mail} disabled={!settings.emailAddress} aria-label="Bericht per E-Mail senden" title="Bericht per E-Mail senden"><Mail size={21} /></button>
        {!settings.emailAddress && <p className="hint">E-Mail-Adresse unter „Daten“ hinterlegen.</p>}
      </section>
    </>
  );
}

function DataSettings({ settings, reload }: { settings: Settings; reload: () => Promise<void> }) {
  const [profileName, setProfileName] = useState(settings.profileName);
  const [emailAddress, setEmailAddress] = useState(settings.emailAddress);
  const [lastExport, setLastExport] = useState(() => localStorage.getItem('weeklystreaks-last-export'));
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
    const stamp = new Date().toISOString();
    localStorage.setItem('weeklystreaks-last-export', stamp);
    setLastExport(stamp);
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
        <div className="backup-status">
          <strong>Lokal gespeichert</strong>
          <span>{lastExport ? `Letzter Export: ${new Date(lastExport).toLocaleString('de-DE')}` : 'Noch kein JSON-Export erstellt'}</span>
        </div>
        <button className="primary wide" onClick={() => void exportData()}><Download size={18} /> Daten exportieren</button>
        <label className="file-button"><Upload size={18} /> JSON-Datei importieren
          <input type="file" accept="application/json,.json" onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void importData(file);
          }} />
        </label>
        <p className="hint"><strong>Wichtig:</strong> Daten liegen nur lokal in diesem Browser/Gerät. Browserdatenlöschung oder Gerätewechsel können Datenverlust verursachen. Ein E-Mail-Versand ist kein verifiziertes Backup.</p>
      </section>
    </>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="empty">{text}</div>;
}
