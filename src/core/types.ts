/**
 * Domain types. Field names mirror the Supabase tables (snake_case there,
 * camelCase here); see src/core/sync/mapping.ts for the conversion.
 */

export type ModeType = 'BLOCK' | 'ALLOW';
export type TargetType = 'APP' | 'WEBSITE';

export type AppCategory =
  | 'SOCIAL_MEDIA'
  | 'VIDEO_ENTERTAINMENT'
  | 'GAMES'
  | 'SHOPPING'
  | 'BROWSERS'
  | 'COMMUNICATION'
  | 'PRODUCTIVITY'
  | 'EDUCATION'
  | 'OTHER';

export interface FocusMode {
  id: string;
  userId: string;
  name: string;
  description: string;
  modeType: ModeType;
  icon: string;
  colour: string;
  isTemplate: boolean;
  /** True while a focus session is enforcing this mode. */
  isActive: boolean;
  /** Allow Mode only: leave every website reachable and restrict apps only. */
  allowAllWebsites: boolean;
  /** Template the mode was created from, if any. */
  templateKey: string | null;
  /** Incremented on every saved edit. Previous versions live in modeVersions. */
  version: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ModeTarget {
  id: string;
  modeId: string;
  targetType: TargetType;
  /** Android application id, e.g. com.instagram.android */
  packageName: string | null;
  /** iOS bundle id, when known. Screen Time APIs usually expose only opaque tokens. */
  bundleId: string | null;
  /** iOS FamilyActivitySelection application token (opaque, base64). */
  appToken: string | null;
  applicationName: string | null;
  category: AppCategory | null;
  /** Normalised domain for WEBSITE targets, e.g. instagram.com */
  domain: string | null;
  createdAt: string;
}

export interface ModeVersion {
  id: string;
  modeId: string;
  version: number;
  snapshot: { mode: FocusMode; targets: ModeTarget[] };
  createdAt: string;
}

/** Input for an app target chosen in the picker. */
export interface AppSelection {
  packageName?: string | null;
  bundleId?: string | null;
  appToken?: string | null;
  applicationName: string;
  category?: AppCategory | null;
}

export interface ModeDraft {
  name: string;
  description?: string;
  modeType: ModeType;
  icon: string;
  colour: string;
  allowAllWebsites?: boolean;
  apps: AppSelection[];
  websites: string[];
  templateKey?: string | null;
}

export type SessionStatus =
  | 'INACTIVE'
  | 'ACTIVATING'
  | 'ACTIVE'
  | 'UNLOCK_REQUESTED'
  | 'EMERGENCY_UNLOCKED'
  | 'COMPLETED'
  | 'FAILED';

export type ActivationSource = 'NFC' | 'REMOTE' | 'SCHEDULE' | 'SIMULATION';

export type EndingReason =
  /** Manual session ended by the user. */
  | 'USER_ENDED'
  /** A session with a planned end (scheduled) was ended by the user before it. */
  | 'USER_ENDED_EARLY'
  /** The schedule's end time was reached. */
  | 'SCHEDULE_ENDED'
  /** An emergency unlock credit was spent. */
  | 'EMERGENCY_UNLOCK'
  /** Simulated hardware toggle (development only). */
  | 'SIMULATED_HARDWARE'
  /** Physical NFC toggle (future). */
  | 'NFC_TOGGLE'
  /** The enforcement engine could not apply restrictions. */
  | 'ACTIVATION_FAILED'
  /** The app recovered a session that could not be restored. */
  | 'RECOVERY_FAILED';

export interface FocusSession {
  id: string;
  userId: string;
  modeId: string;
  /** Mode as it was when the session started, used for recovery and history. */
  modeSnapshot: {
    name: string;
    modeType: ModeType;
    icon: string;
    colour: string;
    appCount: number;
    websiteCount: number;
  };
  startedAt: string;
  endedAt: string | null;
  sessionStatus: SessionStatus;
  activationSource: ActivationSource;
  endingReason: EndingReason | null;
  durationSeconds: number | null;
  /** Set when started by a schedule. */
  scheduleId: string | null;
  /** `${scheduleId}@${localDate}` for scheduled sessions. */
  occurrenceKey: string | null;
  /** Planned end (scheduled sessions only). Manual sessions never inherit one. */
  plannedEndAt: string | null;
  /** Strict Mode as captured when the session started (or was strengthened). */
  strict: boolean;
  failureReason: string | null;
  /** False when the enforcement engine reported a problem since activation. */
  enforcementHealthy: boolean;
  updatedAt: string;
}

export interface Schedule {
  id: string;
  userId: string;
  modeId: string;
  scheduleName: string;
  /** Local wall time "HH:mm" */
  startTime: string;
  /** Local wall time "HH:mm"; null = runs until ended manually. Earlier than start = crosses midnight. */
  endTime: string | null;
  /** 0 = Sunday ... 6 = Saturday, the day the occurrence starts. */
  weekdays: number[];
  timezone: string;
  isEnabled: boolean;
  createdAt: string;
  updatedAt: string;
}

export type ScheduleDraft = Pick<
  Schedule,
  'modeId' | 'scheduleName' | 'startTime' | 'endTime' | 'weekdays' | 'isEnabled'
> & { timezone?: string };

export interface EmergencyUnlockState {
  id: string;
  userId: string;
  initialCredits: number;
  remainingCredits: number;
  updatedAt: string;
}

export interface EmergencyUnlockEvent {
  id: string;
  userId: string;
  sessionId: string;
  /** Idempotency key; one per session, so retries never spend twice. */
  clientEventId: string;
  creditsBefore: number;
  creditsAfter: number;
  createdAt: string;
}

export type PermissionStatus = 'GRANTED' | 'DENIED' | 'NOT_DETERMINED' | 'UNAVAILABLE';

export interface DevicePermission {
  id: string;
  userId: string;
  permissionName: string;
  permissionStatus: PermissionStatus;
  lastCheckedAt: string;
}

export interface StrictModeSettings {
  enabled: boolean;
  /** User acknowledged the consequences warning. */
  acknowledgedAt: string | null;
  updatedAt: string | null;
}

export interface UserSettings {
  timezone: string;
  strictMode: StrictModeSettings;
  themePreference: 'system' | 'light' | 'dark';
}
