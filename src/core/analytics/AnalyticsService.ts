import type { Clock } from '../clock';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { addDays, dateKey, type LocalDate, localDateOf, weekdayOf } from '../schedules/time';
import type { FocusSession } from '../types';

/**
 * Focus analytics, computed only from stored session records. Every metric
 * carries the ids of the sessions it was computed from, so the UI can show
 * exactly which sessions are behind a number. Nothing is estimated or
 * randomised.
 *
 * Counting rules (also shown in the app):
 * - Focus time: duration of every session that ended normally or by emergency
 *   unlock. Failed activations count as zero. A running session is excluded
 *   until it ends.
 * - Completed: ended by the user (manual session), at the schedule's end, or
 *   by the hardware toggle.
 * - Cancelled: ended by emergency unlock, or a scheduled session ended early.
 * - Days are attributed in the user's timezone, by the day the session started.
 */

export interface Metric<T = number> {
  value: T;
  sessionIds: string[];
}

export interface DayBucket {
  date: string;
  label: string;
  seconds: number;
  sessionIds: string[];
}

export interface PeriodComparison {
  currentLabel: string;
  previousLabel: string;
  currentSeconds: number;
  previousSeconds: number;
  changePercent: number | null;
  currentSessionIds: string[];
  previousSessionIds: string[];
}

export interface ModeBreakdown {
  modeId: string;
  name: string;
  colour: string;
  seconds: number;
  sessions: number;
  sessionIds: string[];
}

export interface AnalyticsSummary {
  totalFocusSeconds: Metric;
  sessionsCompleted: Metric;
  sessionsCancelled: Metric;
  sessionsFailed: Metric;
  averageSessionSeconds: Metric;
  emergencyUnlocksUsed: Metric;
  longestSessionSeconds: Metric;
  currentStreakDays: number;
  byMode: ModeBreakdown[];
  daily: DayBucket[];
  weekly: PeriodComparison;
  monthly: PeriodComparison;
  timezone: string;
}

const COMPLETED_REASONS = new Set(['USER_ENDED', 'SCHEDULE_ENDED', 'SIMULATED_HARDWARE', 'NFC_TOGGLE']);

export function isCompleted(s: FocusSession) {
  return s.sessionStatus === 'COMPLETED' && COMPLETED_REASONS.has(s.endingReason ?? '');
}
export function isCancelled(s: FocusSession) {
  return s.sessionStatus === 'EMERGENCY_UNLOCKED' || (s.sessionStatus === 'COMPLETED' && s.endingReason === 'USER_ENDED_EARLY');
}
export function countsTowardFocus(s: FocusSession) {
  return (s.sessionStatus === 'COMPLETED' || s.sessionStatus === 'EMERGENCY_UNLOCKED') && !!s.endedAt;
}

export function sessionSeconds(s: FocusSession): number {
  if (s.durationSeconds !== null && s.durationSeconds !== undefined) return s.durationSeconds;
  if (!s.endedAt) return 0;
  return Math.max(0, Math.floor((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000));
}

export class AnalyticsService {
  constructor(
    private readonly db: LocalDatabase,
    private readonly clock: Clock,
  ) {}

  summary(opts: { days?: number } = {}): AnalyticsSummary {
    const doc = this.db.snapshot;
    const tz = doc.settings.timezone;
    const now = this.clock.now();
    const sessions = doc.sessions.filter((s) => s.userId === doc.userId);
    const focus = sessions.filter(countsTowardFocus);
    const completed = sessions.filter(isCompleted);
    const cancelled = sessions.filter(isCancelled);
    const failed = sessions.filter((s) => s.sessionStatus === 'FAILED');
    const total = sum(focus);
    const longest = focus.reduce<FocusSession | null>((m, s) => (!m || sessionSeconds(s) > sessionSeconds(m) ? s : m), null);

    // By mode
    const modes = new Map<string, ModeBreakdown>();
    for (const s of focus) {
      const live = doc.modes.find((m) => m.id === s.modeId);
      const b = modes.get(s.modeId) ?? {
        modeId: s.modeId,
        name: live?.name ?? `${s.modeSnapshot.name} (deleted)`,
        colour: live?.colour ?? s.modeSnapshot.colour,
        seconds: 0,
        sessions: 0,
        sessionIds: [],
      };
      b.seconds += sessionSeconds(s);
      b.sessions += 1;
      b.sessionIds.push(s.id);
      modes.set(s.modeId, b);
    }

    // Daily
    const today = localDateOf(now, tz);
    const days = opts.days ?? 14;
    const buckets = new Map<string, DayBucket>();
    for (let i = days - 1; i >= 0; i--) {
      const d = addDays(today, -i);
      buckets.set(dateKey(d), { date: dateKey(d), label: dayLabel(d), seconds: 0, sessionIds: [] });
    }
    const dayOf = (s: FocusSession) => dateKey(localDateOf(new Date(s.startedAt), tz));
    for (const s of focus) {
      const b = buckets.get(dayOf(s));
      if (b) {
        b.seconds += sessionSeconds(s);
        b.sessionIds.push(s.id);
      }
    }

    // Weekly (weeks start Monday) and monthly comparisons
    const weekStart = addDays(today, -((weekdayOf(today) + 6) % 7));
    const prevWeekStart = addDays(weekStart, -7);
    const inRange = (s: FocusSession, from: LocalDate, toExclusive: LocalDate) => {
      const k = dayOf(s);
      return k >= dateKey(from) && k < dateKey(toExclusive);
    };
    const weekly = compare(
      focus.filter((s) => inRange(s, weekStart, addDays(today, 1))),
      focus.filter((s) => inRange(s, prevWeekStart, weekStart)),
      'This week',
      'Last week',
    );
    const monthStart: LocalDate = { year: today.year, month: today.month, day: 1 };
    const prevMonthStart: LocalDate =
      today.month === 1 ? { year: today.year - 1, month: 12, day: 1 } : { year: today.year, month: today.month - 1, day: 1 };
    const monthly = compare(
      focus.filter((s) => inRange(s, monthStart, addDays(today, 1))),
      focus.filter((s) => inRange(s, prevMonthStart, monthStart)),
      'This month',
      'Last month',
    );

    // Streak: consecutive days up to today (or yesterday) with any focus time.
    const focusDays = new Set(focus.map(dayOf));
    let streak = 0;
    let cursor = focusDays.has(dateKey(today)) ? today : addDays(today, -1);
    while (focusDays.has(dateKey(cursor))) {
      streak++;
      cursor = addDays(cursor, -1);
    }

    return {
      totalFocusSeconds: { value: total, sessionIds: focus.map((s) => s.id) },
      sessionsCompleted: { value: completed.length, sessionIds: completed.map((s) => s.id) },
      sessionsCancelled: { value: cancelled.length, sessionIds: cancelled.map((s) => s.id) },
      sessionsFailed: { value: failed.length, sessionIds: failed.map((s) => s.id) },
      averageSessionSeconds: {
        value: focus.length ? Math.round(total / focus.length) : 0,
        sessionIds: focus.map((s) => s.id),
      },
      emergencyUnlocksUsed: {
        value: sessions.filter((s) => s.endingReason === 'EMERGENCY_UNLOCK').length,
        sessionIds: sessions.filter((s) => s.endingReason === 'EMERGENCY_UNLOCK').map((s) => s.id),
      },
      longestSessionSeconds: { value: longest ? sessionSeconds(longest) : 0, sessionIds: longest ? [longest.id] : [] },
      currentStreakDays: streak,
      byMode: [...modes.values()].sort((a, b) => b.seconds - a.seconds),
      daily: [...buckets.values()],
      weekly,
      monthly,
      timezone: tz,
    };
  }

  sessionsByIds(ids: string[]): FocusSession[] {
    const set = new Set(ids);
    return this.db.snapshot.sessions
      .filter((s) => set.has(s.id))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }
}

function sum(list: FocusSession[]) {
  return list.reduce((t, s) => t + sessionSeconds(s), 0);
}

function compare(cur: FocusSession[], prev: FocusSession[], currentLabel: string, previousLabel: string): PeriodComparison {
  const c = sum(cur);
  const p = sum(prev);
  return {
    currentLabel,
    previousLabel,
    currentSeconds: c,
    previousSeconds: p,
    changePercent: p === 0 ? null : Math.round(((c - p) / p) * 100),
    currentSessionIds: cur.map((s) => s.id),
    previousSessionIds: prev.map((s) => s.id),
  };
}

const SHORT_DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
function dayLabel(d: LocalDate) {
  return SHORT_DAYS[weekdayOf(d)];
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m`;
  return `${s}s`;
}

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}
