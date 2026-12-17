import type { OffgridConfig } from '../config';
import { type Clock, newId } from '../clock';
import { OffgridError } from '../errors';
import type { EnforcementEngine, RestrictionPlan } from '../enforcement/EnforcementEngine';
import { ESSENTIAL_ANDROID_PACKAGES } from '../apps/catalog';
import type { LocalDatabase, UserDocument } from '../storage/LocalDatabase';
import { enqueue } from '../sync/outbox';
import type {
  ActivationSource,
  EmergencyUnlockEvent,
  EndingReason,
  FocusSession,
  SessionStatus,
} from '../types';
import { assertTransition, LIVE_STATES } from './stateMachine';

export interface StartRequest {
  modeId: string;
  source: ActivationSource;
  scheduleId?: string | null;
  occurrenceKey?: string | null;
  plannedEndAt?: string | null;
  /** Backdate the start (e.g. a scheduled session the OS started while the app was closed). */
  startedAt?: string | null;
}

/** Who is asking to end a session. Strict Mode decides which of these are honoured. */
export type UnlockSource = 'APP' | 'SIMULATED_HARDWARE' | 'NFC';

export interface RecoveryReport {
  recovered: FocusSession | null;
  action: 'NONE' | 'RESUMED' | 'REAPPLIED' | 'FAILED_ACTIVATION' | 'REVERTED_UNLOCK_REQUEST' | 'DEGRADED';
  message: string | null;
}

/**
 * The focus session engine. All session state lives in the local database,
 * not in UI timers: elapsed time is always computed from the persisted
 * start timestamp, so it survives app restarts and device reboots.
 */
export class SessionEngine {
  constructor(
    private readonly db: LocalDatabase,
    private readonly enforcement: EnforcementEngine,
    private readonly getConfig: () => OffgridConfig,
    private readonly clock: Clock,
  ) {}

  // ---------- Queries ----------

  current(): FocusSession | null {
    return currentSession(this.db.snapshot);
  }

  status(): SessionStatus {
    return this.current()?.sessionStatus ?? 'INACTIVE';
  }

  elapsedSeconds(session: FocusSession | null = this.current(), now: Date = this.clock.now()): number {
    if (!session) return 0;
    const end = session.endedAt ? new Date(session.endedAt) : now;
    return Math.max(0, Math.floor((end.getTime() - new Date(session.startedAt).getTime()) / 1000));
  }

  history(): FocusSession[] {
    return [...this.db.snapshot.sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  }

  /** Whether the app's own End button may end the current session. */
  canEndFromApp(): { allowed: boolean; reason: string | null } {
    const s = this.current();
    if (!s) return { allowed: false, reason: 'No session is running.' };
    if (s.strict) {
      return {
        allowed: false,
        reason: 'Strict Mode is on for this session. It ends at its scheduled time, with your OFFGRID hardware, or with an emergency unlock.',
      };
    }
    return { allowed: true, reason: null };
  }

  // ---------- Start ----------

  async start(req: StartRequest): Promise<FocusSession> {
    // Phase 1: persist ACTIVATING before touching the OS, so a crash mid-activation is recoverable.
    const session = await this.db.transaction((doc) => {
      const existing = currentSession(doc);
      if (existing) {
        // Duplicate activation (double tap, schedule firing twice): return the running session.
        if (existing.modeId === req.modeId && (existing.occurrenceKey ?? null) === (req.occurrenceKey ?? null)) {
          return { duplicate: true as const, session: existing };
        }
        throw new OffgridError(
          'SESSION_ALREADY_ACTIVE',
          `${existing.modeSnapshot.name} is already running. End it before starting another mode.`,
        );
      }
      const mode = doc.modes.find((m) => m.id === req.modeId);
      if (!mode) throw new OffgridError('MODE_NOT_FOUND', 'That mode no longer exists.');
      const targets = doc.targets.filter((t) => t.modeId === mode.id);
      const now = this.clock.now().toISOString();
      const s: FocusSession = {
        id: newId(),
        userId: doc.userId,
        modeId: mode.id,
        modeSnapshot: {
          name: mode.name,
          modeType: mode.modeType,
          icon: mode.icon,
          colour: mode.colour,
          appCount: targets.filter((t) => t.targetType === 'APP').length,
          websiteCount: targets.filter((t) => t.targetType === 'WEBSITE').length,
        },
        startedAt: req.startedAt ?? now,
        endedAt: null,
        sessionStatus: 'ACTIVATING',
        activationSource: req.source,
        endingReason: null,
        durationSeconds: null,
        scheduleId: req.scheduleId ?? null,
        occurrenceKey: req.occurrenceKey ?? null,
        // Manual sessions never carry a planned end, even if a schedule ran earlier.
        plannedEndAt: req.source === 'SCHEDULE' ? req.plannedEndAt ?? null : null,
        strict: doc.settings.strictMode.enabled,
        failureReason: null,
        enforcementHealthy: true,
        updatedAt: now,
      };
      doc.sessions.push(s);
      doc.activeSessionId = s.id;
      enqueue(doc.outbox, 'upsert', 'focus_sessions', s.id, this.clock.now());
      return { duplicate: false as const, session: s };
    });
    if (session.duplicate) return session.session;

    // Phase 2: ask the enforcement engine to apply the mode.
    let result: { ok: boolean; error?: string };
    try {
      result = await this.enforcement.applyRestrictions(this.buildPlan(this.db.snapshot, session.session));
    } catch (e) {
      result = { ok: false, error: e instanceof Error ? e.message : String(e) };
    }

    // Phase 3: record the outcome (a failure is persisted before it is thrown).
    const recorded = await this.db.transaction((doc) => {
      const s = requireSession(doc, session.session.id);
      if (result.ok) {
        this.transition(doc, s, 'ACTIVE');
        const mode = doc.modes.find((m) => m.id === s.modeId);
        if (mode) {
          mode.isActive = true;
          mode.lastUsedAt = s.startedAt;
          enqueue(doc.outbox, 'upsert', 'focus_modes', mode.id, this.clock.now());
        }
        return { ...s };
      }
      s.failureReason = result.error ?? 'The restrictions could not be applied.';
      this.finalize(doc, s, 'FAILED', 'ACTIVATION_FAILED');
      return { ...s };
    });
    if (recorded.sessionStatus === 'FAILED') {
      throw new OffgridError('ACTIVATION_FAILED', `Could not start the session: ${recorded.failureReason}`, {
        sessionId: recorded.id,
      });
    }
    return recorded;
  }

  // ---------- Ending ----------

  /** Step 1 of ending from the app or hardware: the UI then asks for confirmation. */
  async requestUnlock(source: UnlockSource = 'APP'): Promise<FocusSession> {
    return this.db.transaction((doc) => {
      const s = currentSession(doc);
      if (!s) throw new OffgridError('NO_ACTIVE_SESSION', 'No session is running.');
      this.assertUnlockAllowed(s, source);
      if (s.sessionStatus === 'UNLOCK_REQUESTED') return { ...s };
      this.transition(doc, s, 'UNLOCK_REQUESTED');
      return { ...s };
    });
  }

  async cancelUnlock(): Promise<FocusSession> {
    return this.db.transaction((doc) => {
      const s = currentSession(doc);
      if (!s || s.sessionStatus !== 'UNLOCK_REQUESTED') {
        throw new OffgridError('NO_ACTIVE_SESSION', 'There is no unlock request to cancel.');
      }
      this.transition(doc, s, 'ACTIVE');
      return { ...s };
    });
  }

  /** Step 2: end the session. For scheduled sessions this ends that occurrence for good. */
  async confirmUnlock(source: UnlockSource = 'APP'): Promise<FocusSession> {
    const current = this.current();
    if (!current) throw new OffgridError('NO_ACTIVE_SESSION', 'No session is running.');
    this.assertUnlockAllowed(current, source);
    const reason: EndingReason =
      source === 'SIMULATED_HARDWARE'
        ? 'SIMULATED_HARDWARE'
        : source === 'NFC'
          ? 'NFC_TOGGLE'
          : current.plannedEndAt && new Date(current.plannedEndAt) > this.clock.now()
            ? 'USER_ENDED_EARLY'
            : 'USER_ENDED';
    return this.endWith(current.id, 'COMPLETED', reason);
  }

  /** End a scheduled session at its planned end time. */
  async completeScheduled(sessionId: string, endedAt?: string): Promise<FocusSession> {
    return this.endWith(sessionId, 'COMPLETED', 'SCHEDULE_ENDED', endedAt);
  }

  /**
   * Spend one emergency credit to end the current session, Strict Mode or not.
   * Idempotent per session: calling it twice (or after a crash and restart)
   * never spends a second credit.
   */
  async emergencyUnlock(): Promise<{ session: FocusSession; event: EmergencyUnlockEvent }> {
    const current = this.current();
    if (!current) throw new OffgridError('NO_ACTIVE_SESSION', 'No session is running.');
    const clientEventId = `emergency:${current.id}`;

    const outcome = await this.db.transaction((doc) => {
      const s = requireSession(doc, current.id);
      const already = doc.emergencyEvents.find((e) => e.clientEventId === clientEventId);
      if (already) return { session: { ...s }, event: already };
      const state = doc.emergency;
      if (!state || state.remainingCredits <= 0) {
        throw new OffgridError('NO_EMERGENCY_CREDITS', 'You have no emergency unlocks left.');
      }
      const now = this.clock.now();
      const event: EmergencyUnlockEvent = {
        id: newId(),
        userId: doc.userId,
        sessionId: s.id,
        clientEventId,
        creditsBefore: state.remainingCredits,
        creditsAfter: state.remainingCredits - 1,
        createdAt: now.toISOString(),
      };
      state.remainingCredits -= 1;
      state.updatedAt = now.toISOString();
      doc.emergencyEvents.push(event);
      doc.outbox.push({
        id: newId(),
        kind: 'emergency_unlock',
        rowId: s.id,
        clientEventId,
        createdAt: now.toISOString(),
        attempts: 0,
        lastError: null,
      });
      // The session ends in the same transaction as the credit is spent.
      this.finalize(doc, s, 'EMERGENCY_UNLOCKED', 'EMERGENCY_UNLOCK');
      return { session: { ...s }, event };
    });
    await this.liftRestrictions(current.id);
    return outcome;
  }

  // ---------- Recovery ----------

  /**
   * Called on every app start. Reconciles the persisted session with what the
   * enforcement engine reports, so a session survives restarts and the app
   * never shows a stale timer.
   */
  async recover(): Promise<RecoveryReport> {
    await this.db.load();
    const s = this.current();
    if (!s) {
      // Clean up a dangling pointer.
      if (this.db.snapshot.activeSessionId) {
        await this.db.transaction((doc) => {
          doc.activeSessionId = null;
        });
      }
      return { recovered: null, action: 'NONE', message: null };
    }

    const status = await this.safeStatus();

    if (s.sessionStatus === 'ACTIVATING') {
      if (status.active && status.sessionId === s.id) {
        const done = await this.db.transaction((doc) => {
          const x = requireSession(doc, s.id);
          this.transition(doc, x, 'ACTIVE');
          return { ...x };
        });
        return { recovered: done, action: 'RESUMED', message: null };
      }
      const failed = await this.db.transaction((doc) => {
        const x = requireSession(doc, s.id);
        x.failureReason = 'The app closed before the restrictions were applied.';
        this.finalize(doc, x, 'FAILED', 'ACTIVATION_FAILED');
        return { ...x };
      });
      return { recovered: failed, action: 'FAILED_ACTIVATION', message: failed.failureReason };
    }

    let action: RecoveryReport['action'] = 'RESUMED';
    if (s.sessionStatus === 'UNLOCK_REQUESTED') {
      // An unconfirmed unlock does not survive a restart.
      await this.db.transaction((doc) => {
        this.transition(doc, requireSession(doc, s.id), 'ACTIVE');
      });
      action = 'REVERTED_UNLOCK_REQUEST';
    }

    if (!(status.active && status.sessionId === s.id)) {
      const res = await this.safeCall(() => this.enforcement.recoverRestrictions(this.buildPlan(this.db.snapshot, s)));
      const healthy = res.ok;
      const updated = await this.db.transaction((doc) => {
        const x = requireSession(doc, s.id);
        x.enforcementHealthy = healthy;
        x.failureReason = healthy ? null : res.error ?? 'Restrictions could not be restored.';
        x.updatedAt = this.clock.now().toISOString();
        enqueue(doc.outbox, 'upsert', 'focus_sessions', x.id, this.clock.now());
        return { ...x };
      });
      return {
        recovered: updated,
        action: healthy ? 'REAPPLIED' : 'DEGRADED',
        message: healthy ? null : `Your session is still running, but ${updated.failureReason}`,
      };
    }
    return { recovered: this.current(), action, message: null };
  }

  // ---------- Strict Mode hook ----------

  /** Strengthen the running session when Strict Mode is switched on mid-session. */
  async applyStrictToCurrent(): Promise<void> {
    await this.db.transaction((doc) => {
      const s = currentSession(doc);
      if (!s || s.strict) return;
      s.strict = true;
      s.updatedAt = this.clock.now().toISOString();
      enqueue(doc.outbox, 'upsert', 'focus_sessions', s.id, this.clock.now());
    });
    const s = this.current();
    if (s) await this.safeCall(() => this.enforcement.updateRestrictions(this.buildPlan(this.db.snapshot, s)));
  }

  // ---------- Internals ----------

  private assertUnlockAllowed(s: FocusSession, source: UnlockSource) {
    if (source === 'SIMULATED_HARDWARE' && !this.getConfig().devSimulatorEnabled) {
      throw new OffgridError('SOURCE_NOT_AVAILABLE', 'The development simulator is turned off.');
    }
    if (source === 'NFC') {
      throw new OffgridError('SOURCE_NOT_AVAILABLE', 'NFC hardware support is not available yet.');
    }
    if (s.strict && source === 'APP') {
      throw new OffgridError(
        'STRICT_MODE_ACTIVE',
        'Strict Mode is on. This session ends at its scheduled time, with your OFFGRID hardware, or with an emergency unlock.',
      );
    }
  }

  private async endWith(
    sessionId: string,
    status: 'COMPLETED',
    reason: EndingReason,
    endedAt?: string,
  ): Promise<FocusSession> {
    const ended = await this.db.transaction((doc) => {
      const s = requireSession(doc, sessionId);
      if (!LIVE_STATES.has(s.sessionStatus)) return { ...s };
      this.finalize(doc, s, status, reason, endedAt);
      return { ...s };
    });
    await this.liftRestrictions(sessionId);
    return ended;
  }

  private async liftRestrictions(sessionId: string) {
    const res = await this.safeCall(() => this.enforcement.endRestrictions(sessionId));
    if (!res.ok) {
      // The session is over either way; keep a note so the UI can surface it.
      await this.db.transaction((doc) => {
        const s = doc.sessions.find((x) => x.id === sessionId);
        if (s) {
          s.failureReason = `Restrictions may still be applied: ${res.error}`;
          s.enforcementHealthy = false;
        }
      });
    }
  }

  private finalize(
    doc: UserDocument,
    s: FocusSession,
    status: 'COMPLETED' | 'EMERGENCY_UNLOCKED' | 'FAILED',
    reason: EndingReason,
    endedAt?: string,
  ) {
    this.transition(doc, s, status);
    const end = endedAt ?? this.clock.now().toISOString();
    s.endedAt = end < s.startedAt ? s.startedAt : end;
    s.endingReason = reason;
    s.durationSeconds =
      status === 'FAILED' ? 0 : Math.max(0, Math.floor((Date.parse(s.endedAt) - Date.parse(s.startedAt)) / 1000));
    if (doc.activeSessionId === s.id) doc.activeSessionId = null;
    const mode = doc.modes.find((m) => m.id === s.modeId);
    if (mode && mode.isActive) {
      mode.isActive = false;
      enqueue(doc.outbox, 'upsert', 'focus_modes', mode.id, this.clock.now());
    }
  }

  private transition(doc: UserDocument, s: FocusSession, to: SessionStatus) {
    assertTransition(s.sessionStatus, to);
    s.sessionStatus = to;
    s.updatedAt = this.clock.now().toISOString();
    enqueue(doc.outbox, 'upsert', 'focus_sessions', s.id, this.clock.now());
  }

  buildPlan(doc: Readonly<UserDocument>, s: FocusSession): RestrictionPlan {
    const mode = doc.modes.find((m) => m.id === s.modeId);
    const targets = doc.targets.filter((t) => t.modeId === s.modeId);
    return {
      sessionId: s.id,
      modeId: s.modeId,
      modeName: mode?.name ?? s.modeSnapshot.name,
      modeType: mode?.modeType ?? s.modeSnapshot.modeType,
      apps: targets
        .filter((t) => t.targetType === 'APP')
        .map((t) => ({
          packageName: t.packageName,
          bundleId: t.bundleId,
          appToken: t.appToken,
          name: t.applicationName ?? t.packageName ?? 'App',
        })),
      domains: targets.filter((t) => t.targetType === 'WEBSITE').map((t) => t.domain as string),
      allowAllWebsites: mode?.allowAllWebsites ?? false,
      essentialPackages: [...ESSENTIAL_ANDROID_PACKAGES],
      strict: s.strict,
      startedAt: s.startedAt,
      plannedEndAt: s.plannedEndAt,
    };
  }

  private async safeStatus() {
    try {
      return await this.enforcement.getStatus();
    } catch {
      return { active: false, sessionId: null, since: null, isSimulated: this.enforcement.isSimulated, problems: [] };
    }
  }

  private async safeCall(fn: () => Promise<{ ok: boolean; error?: string }>) {
    try {
      return await fn();
    } catch (e) {
      return { ok: false, error: e instanceof Error ? e.message : String(e) };
    }
  }
}

export function currentSession(doc: Readonly<UserDocument>): FocusSession | null {
  if (!doc.activeSessionId) return null;
  const s = doc.sessions.find((x) => x.id === doc.activeSessionId);
  return s && LIVE_STATES.has(s.sessionStatus) ? s : null;
}

function requireSession(doc: UserDocument, id: string): FocusSession {
  const s = doc.sessions.find((x) => x.id === id);
  if (!s) throw new OffgridError('NO_ACTIVE_SESSION', 'That session no longer exists.');
  return s;
}
