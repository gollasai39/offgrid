import type {
  EnforcementEngine,
  EnforcementResult,
  EnforcementStatus,
  NativeScheduleEntry,
  PermissionHealth,
  PlatformCapabilities,
  RestrictionPlan,
} from './EnforcementEngine';
import type { PermissionStatus } from '../types';

/**
 * DEVELOPMENT ONLY. Records what would be enforced; blocks nothing.
 * Every surface that uses it labels the result as simulated.
 */
export class MockEnforcementEngine implements EnforcementEngine {
  readonly kind = 'mock' as const;
  readonly isSimulated = true;

  current: RestrictionPlan | null = null;
  scheduled: NativeScheduleEntry[] = [];
  readonly log: { op: string; sessionId: string | null; at: string }[] = [];

  /** Test hooks. */
  failNextApply: string | null = null;
  failRecovery = false;
  permissions: Record<string, PermissionStatus> = {
    SIMULATED_BLOCKING: 'GRANTED',
  };

  async getCapabilities(): Promise<PlatformCapabilities> {
    return {
      platform: 'mock',
      isSimulated: true,
      appDiscovery: 'SIMULATED',
      appBlocking: 'SIMULATED',
      allowListMode: 'SIMULATED',
      websiteBlocking: 'SIMULATED',
      scheduledActivation: 'SIMULATED',
      uninstallProtection: 'UNSUPPORTED',
      nfc: 'UNSUPPORTED',
      limitations: [
        'Development simulator: no apps or websites are actually blocked on this device.',
        'App lists are clearly labelled mock data.',
        'NFC hardware is not connected yet; hardware actions are simulated.',
      ],
    };
  }

  async applyRestrictions(plan: RestrictionPlan): Promise<EnforcementResult> {
    this.log.push({ op: 'apply', sessionId: plan.sessionId, at: new Date().toISOString() });
    if (this.failNextApply) {
      const error = this.failNextApply;
      this.failNextApply = null;
      return { ok: false, error };
    }
    this.current = plan;
    return { ok: true };
  }

  async updateRestrictions(plan: RestrictionPlan): Promise<EnforcementResult> {
    this.log.push({ op: 'update', sessionId: plan.sessionId, at: new Date().toISOString() });
    this.current = plan;
    return { ok: true };
  }

  async endRestrictions(sessionId: string): Promise<EnforcementResult> {
    this.log.push({ op: 'end', sessionId, at: new Date().toISOString() });
    if (this.current?.sessionId === sessionId) this.current = null;
    return { ok: true };
  }

  async getStatus(): Promise<EnforcementStatus> {
    return {
      active: !!this.current,
      sessionId: this.current?.sessionId ?? null,
      since: this.current?.startedAt ?? null,
      isSimulated: true,
      problems: [],
    };
  }

  async checkPermissionHealth(): Promise<PermissionHealth[]> {
    return Object.entries(this.permissions).map(([permissionName, status]) => ({
      permissionName,
      status,
      required: true,
      label: 'Simulated enforcement',
      explanation: 'The development simulator needs no device permissions.',
    }));
  }

  async recoverRestrictions(plan: RestrictionPlan): Promise<EnforcementResult> {
    this.log.push({ op: 'recover', sessionId: plan.sessionId, at: new Date().toISOString() });
    if (this.failRecovery) return { ok: false, error: 'Simulated recovery failure' };
    this.current = plan;
    return { ok: true };
  }

  async syncScheduledActivations(entries: NativeScheduleEntry[]): Promise<void> {
    this.scheduled = entries;
  }

  /** Simulates the app process dying: the mock loses in-memory state like a real engine might. */
  simulateProcessDeath(): void {
    this.current = null;
  }
}
