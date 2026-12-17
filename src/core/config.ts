/**
 * Runtime configuration for the Modes system.
 *
 * Every limit here has a backend counterpart in the `app_config` table
 * (see supabase/migrations). The backend is authoritative: the app starts
 * with these defaults and replaces them with the server values on sync, and
 * the database enforces the same limits with triggers so a modified client
 * cannot exceed them.
 */
export interface OffgridConfig {
  /** Maximum user-created modes (Brick parity: 10). */
  maxModesPerUser: number;
  /** Maximum combined app + website targets in one mode (Brick parity: 50). */
  maxTargetsPerMode: number;
  /** Emergency unlock credits granted to a new user. */
  initialEmergencyCredits: number;
  /** Default timezone for new users. */
  defaultTimezone: string;
  /**
   * How long after an open-ended schedule's start time the app may still
   * start it (for example after the phone was off at the start time).
   */
  openEndedScheduleCatchUpMinutes: number;
  /** Whether the development simulator (simulated hardware actions) is enabled. */
  devSimulatorEnabled: boolean;
  /** Milliseconds the user must hold the remote activation button. */
  pressAndHoldMs: number;
}

export const DEFAULT_CONFIG: OffgridConfig = {
  maxModesPerUser: 10,
  maxTargetsPerMode: 50,
  initialEmergencyCredits: 5,
  defaultTimezone: 'Asia/Kolkata',
  openEndedScheduleCatchUpMinutes: 60,
  devSimulatorEnabled: true,
  pressAndHoldMs: 1500,
};

/** Server keys in `app_config` mapped to config fields. */
export const REMOTE_CONFIG_KEYS: Record<string, keyof OffgridConfig> = {
  max_modes_per_user: 'maxModesPerUser',
  max_targets_per_mode: 'maxTargetsPerMode',
  initial_emergency_credits: 'initialEmergencyCredits',
  default_timezone: 'defaultTimezone',
};

export function mergeRemoteConfig(
  base: OffgridConfig,
  remote: Record<string, unknown>,
): OffgridConfig {
  const next: OffgridConfig = { ...base };
  for (const [key, field] of Object.entries(REMOTE_CONFIG_KEYS)) {
    const value = remote[key];
    if (value === undefined || value === null) continue;
    const current = next[field];
    if (typeof current === 'number') {
      const n = Number(value);
      if (Number.isFinite(n) && n >= 0) (next as unknown as Record<string, unknown>)[field] = n;
    } else if (typeof current === 'string' && typeof value === 'string') {
      (next as unknown as Record<string, unknown>)[field] = value;
    }
  }
  return next;
}
