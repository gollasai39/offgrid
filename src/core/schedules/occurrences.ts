import type { Schedule } from '../types';
import { addDays, dateKey, localDateOf, type LocalDate, minutesOf, parseHHmm, tzOffsetMinutes, weekdayOf, zonedToUtc } from './time';

export interface Occurrence {
  scheduleId: string;
  modeId: string;
  key: string;
  localDate: string;
  startAt: Date;
  /** null for open-ended schedules. */
  endAt: Date | null;
}

export function occurrenceOn(s: Schedule, d: LocalDate): Occurrence | null {
  if (!s.weekdays.includes(weekdayOf(d))) return null;
  const start = parseHHmm(s.startTime);
  if (!start) return null;
  const startAt = zonedToUtc(d.year, d.month, d.day, start.hour, start.minute, s.timezone);
  let endAt: Date | null = null;
  if (s.endTime) {
    const end = parseHHmm(s.endTime);
    if (!end) return null;
    const crosses = minutesOf(s.endTime) <= minutesOf(s.startTime);
    const ed = crosses ? addDays(d, 1) : d;
    endAt = zonedToUtc(ed.year, ed.month, ed.day, end.hour, end.minute, s.timezone);
  }
  return { scheduleId: s.id, modeId: s.modeId, key: `${s.id}@${dateKey(d)}`, localDate: dateKey(d), startAt, endAt };
}

/** Occurrences whose window contains `now`. Open-ended ones count for `catchUpMinutes` after starting. */
export function occurrencesAt(s: Schedule, now: Date, catchUpMinutes: number): Occurrence[] {
  const today = localDateOf(now, s.timezone);
  const out: Occurrence[] = [];
  for (const d of [addDays(today, -1), today]) {
    const o = occurrenceOn(s, d);
    if (!o) continue;
    const windowEnd = o.endAt ?? new Date(o.startAt.getTime() + catchUpMinutes * 60000);
    if (o.startAt <= now && now < windowEnd) out.push(o);
  }
  return out;
}

/** Upcoming occurrence starts after `now`, across all given schedules, soonest first. */
export function upcomingOccurrences(schedules: Schedule[], now: Date, days = 8): Occurrence[] {
  const out: Occurrence[] = [];
  for (const s of schedules) {
    if (!s.isEnabled) continue;
    const today = localDateOf(now, s.timezone);
    for (let i = 0; i <= days; i++) {
      const o = occurrenceOn(s, addDays(today, i));
      if (o && o.startAt > now) out.push(o);
    }
  }
  return out.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

// ---------- Overlap detection ----------

const WEEK = 7 * 1440;

/** Weekly intervals in minutes since Sunday 00:00, in the reference timezone. */
function weeklyIntervals(s: Schedule, shiftMinutes: number): [number, number][] {
  const start = minutesOf(s.startTime);
  const end = s.endTime ? minutesOf(s.endTime) : null;
  const out: [number, number][] = [];
  for (const d of s.weekdays) {
    const a = d * 1440 + start + shiftMinutes;
    // Open-ended schedules are treated as occupying the rest of that day.
    const b = end === null ? d * 1440 + 1440 + shiftMinutes : end > start ? d * 1440 + end + shiftMinutes : d * 1440 + 1440 + end + shiftMinutes;
    const na = ((a % WEEK) + WEEK) % WEEK;
    const nb = na + (b - a);
    if (nb <= WEEK) out.push([na, nb]);
    else {
      out.push([na, WEEK]);
      out.push([0, nb - WEEK]);
    }
  }
  return out;
}

export interface ScheduleConflict {
  scheduleId: string;
  scheduleName: string;
  weekdays: number[];
}

/** Enabled schedules that overlap `candidate` in time on any weekday. */
export function findConflicts(candidate: Schedule, others: Schedule[], now: Date = new Date()): ScheduleConflict[] {
  if (!candidate.isEnabled) return [];
  const refOffset = tzOffsetMinutes(now, candidate.timezone);
  const mine = weeklyIntervals(candidate, 0);
  const conflicts: ScheduleConflict[] = [];
  for (const o of others) {
    if (o.id === candidate.id || !o.isEnabled) continue;
    // Express the other schedule in the candidate's timezone.
    const shift = refOffset - tzOffsetMinutes(now, o.timezone);
    const theirs = weeklyIntervals(o, shift);
    const days = new Set<number>();
    for (const [a1, b1] of mine) {
      for (const [a2, b2] of theirs) {
        if (a1 < b2 && a2 < b1) days.add(Math.floor(Math.max(a1, a2) / 1440) % 7);
      }
    }
    if (days.size) conflicts.push({ scheduleId: o.id, scheduleName: o.scheduleName, weekdays: [...days].sort() });
  }
  return conflicts;
}
