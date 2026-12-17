import type { OffgridConfig } from '../config';
import { OffgridError } from '../errors';
import type { SessionEngine, StartRequest, UnlockSource } from '../sessions/SessionEngine';
import type { ActivationSource, FocusSession } from '../types';

export interface ActivationOptions {
  scheduleId?: string;
  occurrenceKey?: string;
  plannedEndAt?: string | null;
  startedAt?: string | null;
}

export interface ActivationEvent {
  type: 'activated' | 'ended' | 'failed';
  source: ActivationSource | UnlockSource;
  session: FocusSession | null;
  error?: string;
}

/**
 * Hardware integration point. A future NFC reader implements this and
 * registers with ModeActivationService; until then NFC requests are refused
 * rather than faked.
 */
export interface HardwareTrigger {
  readonly name: string;
  isAvailable(): Promise<boolean>;
}

/**
 * One entry point for every way a mode can start or stop:
 * NFC (future), the app's press-and-hold button (REMOTE), schedules, and the
 * development simulator. Each session records which source started it.
 */
export class ModeActivationService {
  private nfc: HardwareTrigger | null = null;
  private listeners = new Set<(e: ActivationEvent) => void>();
  private onActivated: (() => void) | null = null;

  constructor(
    private readonly sessions: SessionEngine,
    private readonly getConfig: () => OffgridConfig,
  ) {}

  registerNfcTrigger(trigger: HardwareTrigger | null) {
    this.nfc = trigger;
  }

  /** Hook for sync: called after a successful activation or end. */
  setAfterChange(fn: () => void) {
    this.onActivated = fn;
  }

  subscribe(fn: (e: ActivationEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  async sourceAvailable(source: ActivationSource): Promise<boolean> {
    switch (source) {
      case 'NFC':
        return !!this.nfc && (await this.nfc.isAvailable());
      case 'SIMULATION':
        return this.getConfig().devSimulatorEnabled;
      default:
        return true;
    }
  }

  async activate(modeId: string, source: ActivationSource, opts: ActivationOptions = {}): Promise<FocusSession> {
    if (!(await this.sourceAvailable(source))) {
      throw new OffgridError(
        'SOURCE_NOT_AVAILABLE',
        source === 'NFC'
          ? 'NFC hardware is not connected yet. Use the Start button or the simulator.'
          : 'The development simulator is turned off.',
      );
    }
    if (source === 'SCHEDULE' && !opts.scheduleId) {
      throw new OffgridError('VALIDATION_FAILED', 'Scheduled activations need a schedule.');
    }
    const req: StartRequest = {
      modeId,
      source,
      scheduleId: source === 'SCHEDULE' ? opts.scheduleId : null,
      occurrenceKey: source === 'SCHEDULE' ? opts.occurrenceKey : null,
      plannedEndAt: source === 'SCHEDULE' ? opts.plannedEndAt ?? null : null,
      startedAt: opts.startedAt ?? null,
    };
    try {
      const session = await this.sessions.start(req);
      this.emit({ type: 'activated', source, session });
      this.onActivated?.();
      return session;
    } catch (e) {
      this.emit({ type: 'failed', source, session: null, error: e instanceof Error ? e.message : String(e) });
      this.onActivated?.();
      throw e;
    }
  }

  /** End the running session from the app (press-and-hold + confirm), hardware or simulator. */
  async deactivate(source: UnlockSource = 'APP'): Promise<FocusSession> {
    if (source === 'NFC' && !(await this.sourceAvailable('NFC'))) {
      throw new OffgridError('SOURCE_NOT_AVAILABLE', 'NFC hardware is not connected yet.');
    }
    await this.sessions.requestUnlock(source);
    const session = await this.sessions.confirmUnlock(source);
    this.emit({ type: 'ended', source, session });
    this.onActivated?.();
    return session;
  }

  /**
   * DEVELOPMENT SIMULATOR. Labelled as simulated everywhere it appears; it
   * stands in for tapping the OFFGRID hardware and never claims a real scan.
   */
  async simulateHardwareTap(modeId: string): Promise<{ action: 'started' | 'ended'; session: FocusSession }> {
    if (!this.getConfig().devSimulatorEnabled) {
      throw new OffgridError('SOURCE_NOT_AVAILABLE', 'The development simulator is turned off.');
    }
    const current = this.sessions.current();
    if (current) return { action: 'ended', session: await this.deactivate('SIMULATED_HARDWARE') };
    return { action: 'started', session: await this.activate(modeId, 'SIMULATION') };
  }

  private emit(e: ActivationEvent) {
    for (const l of this.listeners) l(e);
  }
}
