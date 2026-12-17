import type { Clock } from '../clock';
import { OffgridError } from '../errors';
import type { EnforcementEngine, PermissionHealth, PlatformCapabilities } from '../enforcement/EnforcementEngine';
import type { SessionEngine } from '../sessions/SessionEngine';
import { currentSession } from '../sessions/SessionEngine';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { enqueue } from '../sync/outbox';
import type { StrictModeSettings } from '../types';

export const STRICT_MODE_WARNING = [
  'While Strict Mode is on, the End button in OFFGRID is disabled for running sessions.',
  'A session then ends only at its scheduled end time, with your OFFGRID hardware (once connected), or by spending an emergency unlock.',
  'You can switch Strict Mode off only when no session is running.',
  'OFFGRID uses the controls your phone offers. It cannot stop you from changing system settings, revoking permissions or uninstalling apps where the operating system allows it.',
];

export interface StrictReadiness {
  ready: boolean;
  capabilities: PlatformCapabilities;
  permissions: PermissionHealth[];
  missing: PermissionHealth[];
  limitations: string[];
}

export class StrictModeService {
  constructor(
    private readonly db: LocalDatabase,
    private readonly sessions: SessionEngine,
    private readonly enforcement: EnforcementEngine,
    private readonly clock: Clock,
  ) {}

  settings(): StrictModeSettings {
    return this.db.snapshot.settings.strictMode;
  }

  /** Whether the toggle can change right now, and why not. */
  canChange(to: boolean): { allowed: boolean; reason: string | null } {
    const active = currentSession(this.db.snapshot);
    if (!active) return { allowed: true, reason: null };
    if (to) return { allowed: true, reason: null }; // strengthening is always allowed
    return {
      allowed: false,
      reason: 'Strict Mode cannot be switched off while a session is running. End the session first.',
    };
  }

  async setEnabled(enabled: boolean, opts: { acknowledgedWarning?: boolean } = {}): Promise<StrictModeSettings> {
    const check = this.canChange(enabled);
    if (!check.allowed) throw new OffgridError('STRICT_MODE_LOCKED', check.reason as string);
    if (enabled && !opts.acknowledgedWarning) {
      throw new OffgridError('VALIDATION_FAILED', 'Read and accept the Strict Mode warning first.');
    }
    const settings = await this.db.transaction((doc) => {
      const now = this.clock.now().toISOString();
      doc.settings.strictMode = {
        enabled,
        acknowledgedAt: enabled ? now : doc.settings.strictMode.acknowledgedAt,
        updatedAt: now,
      };
      enqueue(doc.outbox, 'upsert', 'user_settings', doc.userId, this.clock.now());
      return doc.settings.strictMode;
    });
    if (enabled && currentSession(this.db.snapshot)) {
      await this.sessions.applyStrictToCurrent();
    }
    return settings;
  }

  /** Permission-health check shown before enabling and on the Strict Mode screen. */
  async readiness(): Promise<StrictReadiness> {
    const [capabilities, permissions] = await Promise.all([
      this.enforcement.getCapabilities(),
      this.enforcement.checkPermissionHealth(),
    ]);
    const missing = permissions.filter((p) => p.required && p.status !== 'GRANTED');
    return {
      ready: missing.length === 0,
      capabilities,
      permissions,
      missing,
      limitations: capabilities.limitations,
    };
  }
}
