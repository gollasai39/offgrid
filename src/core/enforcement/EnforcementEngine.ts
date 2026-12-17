import type { ModeType, PermissionStatus } from '../types';

/**
 * The enforcement engine is the only part of OFFGRID that touches the OS.
 * Mode configuration, sessions and schedules never call platform APIs
 * directly; they hand a RestrictionPlan to an engine and record what it
 * reports. This keeps the configuration system testable and lets each
 * platform implement only what it can genuinely enforce.
 */

export interface RestrictionPlanApp {
  packageName: string | null;
  bundleId: string | null;
  /** iOS opaque ApplicationToken from FamilyActivitySelection. */
  appToken: string | null;
  name: string;
}

export interface RestrictionPlan {
  sessionId: string;
  modeId: string;
  modeName: string;
  modeType: ModeType;
  apps: RestrictionPlanApp[];
  domains: string[];
  /** Allow Mode: leave all websites reachable. */
  allowAllWebsites: boolean;
  /** Apps that must stay reachable regardless of mode. */
  essentialPackages: string[];
  strict: boolean;
  startedAt: string;
  /** Planned end for scheduled sessions, so native code can lift restrictions on time. */
  plannedEndAt: string | null;
}

export type CapabilitySupport = 'SUPPORTED' | 'PARTIAL' | 'UNSUPPORTED' | 'SIMULATED';

export interface PlatformCapabilities {
  platform: 'android' | 'ios' | 'mock';
  /** True for the development engine. Nothing is blocked on the device. */
  isSimulated: boolean;
  appDiscovery: CapabilitySupport;
  appBlocking: CapabilitySupport;
  allowListMode: CapabilitySupport;
  websiteBlocking: CapabilitySupport;
  scheduledActivation: CapabilitySupport;
  /** Whether the OS can add friction to uninstalling during Strict Mode. */
  uninstallProtection: CapabilitySupport;
  nfc: CapabilitySupport;
  /** Human-readable limitations to show in the UI. Never overstated. */
  limitations: string[];
}

export interface EnforcementStatus {
  active: boolean;
  sessionId: string | null;
  since: string | null;
  isSimulated: boolean;
  /** Problems the engine noticed, e.g. a permission was revoked mid-session. */
  problems: string[];
}

export interface PermissionHealth {
  permissionName: string;
  status: PermissionStatus;
  /** Whether enforcement needs this permission. */
  required: boolean;
  label: string;
  explanation: string;
}

export interface EnforcementResult {
  ok: boolean;
  error?: string;
}

export interface EnforcementEngine {
  readonly kind: 'mock' | 'android' | 'ios';
  readonly isSimulated: boolean;
  getCapabilities(): Promise<PlatformCapabilities>;
  applyRestrictions(plan: RestrictionPlan): Promise<EnforcementResult>;
  updateRestrictions(plan: RestrictionPlan): Promise<EnforcementResult>;
  endRestrictions(sessionId: string): Promise<EnforcementResult>;
  getStatus(): Promise<EnforcementStatus>;
  checkPermissionHealth(): Promise<PermissionHealth[]>;
  /** Re-apply restrictions after an app restart or device reboot. */
  recoverRestrictions(plan: RestrictionPlan): Promise<EnforcementResult>;
  /** Hand upcoming scheduled activations to the OS scheduler (AlarmManager / DeviceActivity). */
  syncScheduledActivations?(entries: NativeScheduleEntry[]): Promise<void>;
  /**
   * Scheduled occurrences the OS started while the app was closed. The
   * scheduler uses these to record the true start time.
   */
  drainNativeStarts?(): Promise<{ occurrenceKey: string; at: string }[]>;
}

export interface NativeScheduleEntry {
  scheduleId: string;
  occurrenceKey: string;
  startAt: string;
  endAt: string | null;
  plan: Omit<RestrictionPlan, 'sessionId' | 'startedAt'>;
}
