import type {
  EnforcementEngine,
  EnforcementResult,
  EnforcementStatus,
  NativeScheduleEntry,
  PermissionHealth,
  PlatformCapabilities,
  RestrictionPlan,
} from '../core/enforcement/EnforcementEngine';
import type { OffgridEnforcementNative } from '../../modules/offgrid-enforcement';

function parse<T>(json: string, fallback: T): T {
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
}

abstract class NativeEngineBase implements EnforcementEngine {
  abstract readonly kind: 'android' | 'ios';
  readonly isSimulated = false;
  constructor(protected readonly native: OffgridEnforcementNative) {}

  abstract getCapabilities(): Promise<PlatformCapabilities>;

  async applyRestrictions(plan: RestrictionPlan): Promise<EnforcementResult> {
    return parse(await this.native.applyRestrictions(JSON.stringify(plan)), { ok: false, error: 'Bad native response' });
  }
  async updateRestrictions(plan: RestrictionPlan): Promise<EnforcementResult> {
    return this.applyRestrictions(plan);
  }
  async endRestrictions(sessionId: string): Promise<EnforcementResult> {
    return parse(await this.native.endRestrictions(sessionId), { ok: false, error: 'Bad native response' });
  }
  async getStatus(): Promise<EnforcementStatus> {
    return parse(await this.native.getStatus(), {
      active: false,
      sessionId: null,
      since: null,
      isSimulated: false,
      problems: ['Could not read enforcement status.'],
    });
  }
  async checkPermissionHealth(): Promise<PermissionHealth[]> {
    return parse(await this.native.checkPermissions(), []);
  }
  async recoverRestrictions(plan: RestrictionPlan): Promise<EnforcementResult> {
    return this.applyRestrictions(plan);
  }
  async syncScheduledActivations(entries: NativeScheduleEntry[]): Promise<void> {
    await this.native.syncSchedule(JSON.stringify(entries));
  }
}

/**
 * Android: UsageStats foreground detection + a full-screen block activity,
 * run by a foreground service. See docs/PLATFORM_LIMITATIONS.md.
 */
export class AndroidEnforcementEngine extends NativeEngineBase {
  readonly kind = 'android' as const;

  async drainNativeStarts(): Promise<{ occurrenceKey: string; at: string }[]> {
    const list = parse<{ occurrenceKey: string; at: number }[]>((await this.native.drainNativeStarts?.()) ?? '[]', []);
    return list.map((x) => ({ occurrenceKey: x.occurrenceKey, at: new Date(x.at).toISOString() }));
  }

  async getCapabilities(): Promise<PlatformCapabilities> {
    return {
      platform: 'android',
      isSimulated: false,
      appDiscovery: 'SUPPORTED',
      appBlocking: 'PARTIAL',
      allowListMode: 'PARTIAL',
      websiteBlocking: 'UNSUPPORTED',
      scheduledActivation: 'SUPPORTED',
      uninstallProtection: 'UNSUPPORTED',
      nfc: 'UNSUPPORTED',
      limitations: [
        'Blocked apps are detected and covered by the OFFGRID block screen; a blocked app may be visible for a moment before the screen appears.',
        'Blocking needs Usage access and Display over other apps. If you turn either off in Settings, blocking pauses and OFFGRID warns you.',
        'Website blocking on Android is not implemented yet (planned: an on-device DNS filter using Android VPN service).',
        'Android does not let OFFGRID prevent itself from being uninstalled or force-stopped. Strict Mode disables the End button inside OFFGRID only.',
      ],
    };
  }
}

/** iOS: Screen Time (FamilyControls + ManagedSettings + DeviceActivity). */
export class IOSEnforcementEngine extends NativeEngineBase {
  readonly kind = 'ios' as const;

  async getCapabilities(): Promise<PlatformCapabilities> {
    return {
      platform: 'ios',
      isSimulated: false,
      appDiscovery: 'PARTIAL',
      appBlocking: 'SUPPORTED',
      allowListMode: 'SUPPORTED',
      websiteBlocking: 'SUPPORTED',
      scheduledActivation: 'PARTIAL',
      uninstallProtection: 'PARTIAL',
      nfc: 'UNSUPPORTED',
      limitations: [
        'Apps are chosen in Apple’s Screen Time picker. iOS does not share app names or a list of installed apps with OFFGRID.',
        'Requires Apple’s Family Controls entitlement for App Store distribution.',
        'You can turn off OFFGRID’s Screen Time access in Settings at any time, which removes all shields.',
        'In Strict Mode, deleting apps is blocked during a session; this ends if Screen Time access is revoked.',
        'Scheduled modes start while OFFGRID is closed only after the DeviceActivity extension is added (pending).',
      ],
    };
  }

  async requestAuthorization(): Promise<string> {
    return (await this.native.requestAuthorization?.()) ?? 'UNAVAILABLE';
  }
}
