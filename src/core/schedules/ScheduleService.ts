import type { OffgridConfig } from '../config';
import { type Clock, newId } from '../clock';
import { OffgridError } from '../errors';
import type { ModeActivationService } from '../activation/ModeActivationService';
import type { EnforcementEngine, NativeScheduleEntry } from '../enforcement/EnforcementEngine';
import { ESSENTIAL_ANDROID_PACKAGES } from '../apps/catalog';
import { currentSession, type SessionEngine } from '../sessions/SessionEngine';
import type { LocalDatabase, ScheduleOccurrenceRecord } from '../storage/LocalDatabase';
import { enqueue } from '../sync/outbox';
import type { FocusSession, Schedule, ScheduleDraft } from '../types';
import { findConflicts, type Occurrence, occurrencesAt, type ScheduleConflict, upcomingOccurrences } from './occurrences';
import { isValidTimeZone, minutesOf, parseHHmm } from './time';

export interface ScheduleValidation {
  ok: boolean;
  errors: string[];
  conflicts: ScheduleConflict[];
}

export interface EvaluationResult {
  started: FocusSession[];
  ended: FocusSession[];
  skipped: ScheduleOccurrenceRecord[];
}

/**
 * Schedule management and the scheduler.
 *
 * `evaluate(now)` is the single place where schedules turn into sessions. The
 * app calls it on launch, on resume, every minute while open, and from the
 * native alarm / DeviceActivity callbacks. Because it is driven by persisted
 * occurrence records rather than timers, it recovers correctly after the app
 * is killed or the device restarts.
 *
 * Each occurrence runs at most once. If the user ends a scheduled session
 * early, that occurrence is finished; a manual session started afterwards
 * does not inherit the schedule's end time.
 */
export class ScheduleService {
  constructor(
    private readonly db: LocalDatabase,
    private readonly sessions: SessionEngine,
    private readonly activation: ModeActivationService,
    private readonly enforcement: EnforcementEngine,
    private readonly getConfig: () => OffgridConfig,
    private readonly clock: Clock,
  ) {}

  list(): Schedule[] {
    return [...this.db.snapshot.schedules].sort(
      (a, b) => minutesOf(a.startTime) - minutesOf(b.startTime) || a.scheduleName.localeCompare(b.scheduleName),
    );
  }

  get(id: string): Schedule {
    const s = this.db.snapshot.schedules.find((x) => x.id === id);
    if (!s) throw new OffgridError('SCHEDULE_NOT_FOUND', 'That schedule no longer exists.');
    return s;
  }

  validate(draft: ScheduleDraft, id?: string): ScheduleValidation {
    const doc = this.db.snapshot;
    const errors: string[] = [];
    const name = (draft.scheduleName ?? '').trim();
    if (!name) errors.push('Give the schedule a name.');
    if (name.length > 40) errors.push('Keep the name under 40 characters.');
    if (!doc.modes.some((m) => m.id === draft.modeId)) errors.push('Choose a mode.');
    if (!parseHHmm(draft.startTime)) errors.push('Choose a start time.');
    if (draft.endTime !== null && draft.endTime !== undefined) {
      if (!parseHHmm(draft.endTime)) errors.push('Choose a valid end time.');
      else if (draft.endTime === draft.startTime) errors.push('The end time must differ from the start time.');
    }
    const weekdays = [...new Set(draft.weekdays ?? [])].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
    if (weekdays.length === 0) errors.push('Pick at least one day.');
    const tz = draft.timezone ?? doc.settings.timezone;
    if (!isValidTimeZone(tz)) errors.push('Choose a valid timezone.');
    const candidate = this.materialize(draft, id);
    const conflicts = errors.length ? [] : findConflicts(candidate, doc.schedules, this.clock.now());
    return { ok: errors.length === 0, errors, conflicts };
  }

  async create(draft: ScheduleDraft, opts: { allowOverlap?: boolean } = {}): Promise<Schedule> {
    this.assertValid(draft, undefined, opts.allowOverlap);
    const s = await this.db.transaction((doc) => {
      const schedule = this.materialize(draft);
      doc.schedules.push(schedule);
      enqueue(doc.outbox, 'upsert', 'schedules', schedule.id, this.clock.now());
      return schedule;
    });
    await this.afterChange();
    return s;
  }

  /** Edits apply to future occurrences; a session already running keeps its end time. */
  async update(id: string, draft: ScheduleDraft, opts: { allowOverlap?: boolean } = {}): Promise<Schedule> {
    this.get(id);
    this.assertValid(draft, id, opts.allowOverlap);
    const s = await this.db.transaction((doc) => {
      const existing = doc.schedules.find((x) => x.id === id);
      if (!existing) throw new OffgridError('SCHEDULE_NOT_FOUND', 'That schedule no longer exists.');
      Object.assign(existing, this.materialize(draft, id, existing));
      enqueue(doc.outbox, 'upsert', 'schedules', id, this.clock.now());
      return { ...existing };
    });
    await this.afterChange();
    return s;
  }

  async setEnabled(id: string, isEnabled: boolean, opts: { allowOverlap?: boolean } = {}): Promise<Schedule> {
    const s = this.get(id);
    return this.update(id, { ...s, isEnabled }, opts);
  }

  async delete(id: string): Promise<void> {
    await this.db.transaction((doc) => {
      doc.schedules = doc.schedules.filter((s) => s.id !== id);
      enqueue(doc.outbox, 'delete', 'schedules', id, this.clock.now());
    });
    await this.afterChange();
  }

  next(now: Date = this.clock.now()): Occurrence | null {
    const handled = new Set(this.db.snapshot.occurrences.map((o) => o.key));
    return upcomingOccurrences(this.db.snapshot.schedules, now).find((o) => !handled.has(o.key)) ?? null;
  }

  upcoming(now: Date = this.clock.now(), days = 8): Occurrence[] {
    return upcomingOccurrences(this.db.snapshot.schedules, now, days);
  }

  nextForSchedule(id: string, now: Date = this.clock.now()): Occurrence | null {
    return upcomingOccurrences(this.db.snapshot.schedules.filter((s) => s.id === id), now)[0] ?? null;
  }

  occurrenceRecord(key: string): ScheduleOccurrenceRecord | undefined {
    return this.db.snapshot.occurrences.find((o) => o.key === key);
  }

  /** Turn due schedules into sessions and end sessions whose schedule is over. */
  async evaluate(now: Date = this.clock.now()): Promise<EvaluationResult> {
    const result: EvaluationResult = { started: [], ended: [], skipped: [] };
    const cfg = this.getConfig();

    // 1. End a scheduled session whose planned end has passed.
    const running = this.sessions.current();
    if (running?.plannedEndAt && new Date(running.plannedEndAt) <= now && running.sessionStatus !== 'ACTIVATING') {
      result.ended.push(await this.sessions.completeScheduled(running.id, running.plannedEndAt));
    }

    // 2. Start the earliest due occurrence that has not been handled.
    const doc = this.db.snapshot;
    const handled = new Set(doc.occurrences.map((o) => o.key));
    const due = doc.schedules
      .filter((s) => s.isEnabled)
      .flatMap((s) => occurrencesAt(s, now, cfg.openEndedScheduleCatchUpMinutes))
      .filter((o) => !handled.has(o.key))
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

    const nativeStarts = new Map<string, string>();
    if (due.length && this.enforcement.drainNativeStarts) {
      try {
        for (const n of await this.enforcement.drainNativeStarts()) nativeStarts.set(n.occurrenceKey, n.at);
      } catch {
        // best-effort
      }
    }

    for (const o of due) {
      const active = currentSession(this.db.snapshot);
      if (active?.occurrenceKey === o.key) {
        // Started before a crash, but not yet recorded.
        await this.record(o, 'STARTED', active.id);
        continue;
      }
      if (active) {
        result.skipped.push(await this.record(o, 'SKIPPED_ACTIVE_SESSION', null));
        continue;
      }
      try {
        const session = await this.activation.activate(o.modeId, 'SCHEDULE', {
          scheduleId: o.scheduleId,
          occurrenceKey: o.key,
          plannedEndAt: o.endAt?.toISOString() ?? null,
          // If the OS already started this occurrence natively, keep its real start time.
          startedAt: nativeStarts.get(o.key) ?? null,
        });
        await this.record(o, 'STARTED', session.id);
        result.started.push(session);
      } catch (e) {
        const sessionId =
          e && typeof e === 'object' && 'details' in e ? ((e as { details?: { sessionId?: string } }).details?.sessionId ?? null) : null;
        result.skipped.push(await this.record(o, 'SKIPPED_FAILED', sessionId));
      }
    }

    await this.pruneOccurrences(now);
    return result;
  }

  /** Hand the next week of activations to the OS scheduler. */
  async syncNative(): Promise<NativeScheduleEntry[]> {
    const doc = this.db.snapshot;
    const entries: NativeScheduleEntry[] = this.upcoming(this.clock.now(), 7).map((o) => {
      const mode = doc.modes.find((m) => m.id === o.modeId);
      const targets = doc.targets.filter((t) => t.modeId === o.modeId);
      return {
        scheduleId: o.scheduleId,
        occurrenceKey: o.key,
        startAt: o.startAt.toISOString(),
        endAt: o.endAt?.toISOString() ?? null,
        plan: {
          modeId: o.modeId,
          modeName: mode?.name ?? 'Focus',
          modeType: mode?.modeType ?? 'BLOCK',
          apps: targets
            .filter((t) => t.targetType === 'APP')
            .map((t) => ({ packageName: t.packageName, bundleId: t.bundleId, appToken: t.appToken, name: t.applicationName ?? '' })),
          domains: targets.filter((t) => t.targetType === 'WEBSITE').map((t) => t.domain as string),
          allowAllWebsites: mode?.allowAllWebsites ?? false,
          essentialPackages: [...ESSENTIAL_ANDROID_PACKAGES],
          strict: doc.settings.strictMode.enabled,
          plannedEndAt: o.endAt?.toISOString() ?? null,
        },
      };
    });
    await this.enforcement.syncScheduledActivations?.(entries);
    return entries;
  }

  // ---------- Internals ----------

  private assertValid(draft: ScheduleDraft, id: string | undefined, allowOverlap?: boolean) {
    const v = this.validate(draft, id);
    if (!v.ok) throw new OffgridError('VALIDATION_FAILED', v.errors[0], v.errors);
    if (v.conflicts.length && !allowOverlap) {
      throw new OffgridError(
        'SCHEDULE_CONFLICT',
        `This overlaps with ${v.conflicts.map((c) => `"${c.scheduleName}"`).join(', ')}. When schedules overlap, the one that starts first runs and the other is skipped.`,
        v.conflicts,
      );
    }
  }

  private materialize(draft: ScheduleDraft, id?: string, existing?: Schedule): Schedule {
    const now = this.clock.now().toISOString();
    return {
      id: id ?? newId(),
      userId: this.db.userId,
      modeId: draft.modeId,
      scheduleName: (draft.scheduleName ?? '').trim(),
      startTime: draft.startTime,
      endTime: draft.endTime ?? null,
      weekdays: [...new Set(draft.weekdays ?? [])].sort(),
      timezone: draft.timezone ?? existing?.timezone ?? this.db.snapshot.settings.timezone,
      isEnabled: draft.isEnabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
  }

  private async record(o: Occurrence, outcome: ScheduleOccurrenceRecord['outcome'], sessionId: string | null) {
    const rec: ScheduleOccurrenceRecord = {
      key: o.key,
      scheduleId: o.scheduleId,
      outcome,
      sessionId,
      recordedAt: this.clock.now().toISOString(),
    };
    await this.db.transaction((doc) => {
      if (!doc.occurrences.some((x) => x.key === o.key)) doc.occurrences.push(rec);
    });
    return rec;
  }

  private async pruneOccurrences(now: Date) {
    const cutoff = new Date(now.getTime() - 14 * 86400000).toISOString();
    if (!this.db.snapshot.occurrences.some((o) => o.recordedAt < cutoff)) return;
    await this.db.transaction((doc) => {
      doc.occurrences = doc.occurrences.filter((o) => o.recordedAt >= cutoff);
    });
  }

  private async afterChange() {
    try {
      await this.syncNative();
    } catch {
      // Native scheduling is best-effort; evaluate() on launch still catches up.
    }
  }
}
