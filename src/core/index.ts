import { DEFAULT_CONFIG, mergeRemoteConfig, type OffgridConfig } from './config';
import { type Clock, systemClock } from './clock';
import { ModeActivationService } from './activation/ModeActivationService';
import { AnalyticsService } from './analytics/AnalyticsService';
import type { AppCatalog } from './apps/catalog';
import { EmergencyUnlockService } from './emergency/EmergencyUnlockService';
import type { EnforcementEngine } from './enforcement/EnforcementEngine';
import { ModeService } from './modes/ModeService';
import { PermissionService } from './permissions/PermissionService';
import { ScheduleService } from './schedules/ScheduleService';
import { type RecoveryReport, SessionEngine } from './sessions/SessionEngine';
import { type KeyValueStore, LocalDatabase } from './storage/LocalDatabase';
import { StrictModeService } from './strict/StrictModeService';
import { type RemoteBackend, SyncService } from './sync/SyncService';
import { isValidTimeZone } from './schedules/time';
import { OffgridError } from './errors';
import { enqueue } from './sync/outbox';

export interface OffgridDeps {
  userId: string;
  store: KeyValueStore;
  enforcement: EnforcementEngine;
  catalog: AppCatalog;
  backend?: RemoteBackend | null;
  clock?: Clock;
  config?: Partial<OffgridConfig>;
}

export interface StartupReport {
  recovery: RecoveryReport;
  scheduleStarted: number;
  scheduleEnded: number;
}

/** Wires the Modes system together. One instance per signed-in user. */
export class Offgrid {
  readonly db: LocalDatabase;
  readonly clock: Clock;
  readonly enforcement: EnforcementEngine;
  readonly catalog: AppCatalog;
  readonly modes: ModeService;
  readonly sessions: SessionEngine;
  readonly activation: ModeActivationService;
  readonly schedules: ScheduleService;
  readonly strict: StrictModeService;
  readonly emergency: EmergencyUnlockService;
  readonly analytics: AnalyticsService;
  readonly permissions: PermissionService;
  readonly sync: SyncService;
  private config: OffgridConfig;
  private backend: RemoteBackend | null;

  constructor(deps: OffgridDeps) {
    this.clock = deps.clock ?? systemClock;
    this.config = { ...DEFAULT_CONFIG, ...deps.config };
    this.backend = deps.backend ?? null;
    const cfg = () => this.config;
    this.db = new LocalDatabase(deps.store, deps.userId, this.config.defaultTimezone);
    this.enforcement = deps.enforcement;
    this.catalog = deps.catalog;
    this.modes = new ModeService(this.db, cfg, this.clock);
    this.sessions = new SessionEngine(this.db, this.enforcement, cfg, this.clock);
    this.activation = new ModeActivationService(this.sessions, cfg);
    this.schedules = new ScheduleService(this.db, this.sessions, this.activation, this.enforcement, cfg, this.clock);
    this.emergency = new EmergencyUnlockService(this.db, cfg, this.clock);
    this.strict = new StrictModeService(this.db, this.sessions, this.enforcement, this.clock);
    this.analytics = new AnalyticsService(this.db, this.clock);
    this.permissions = new PermissionService(this.db, this.enforcement, this.clock);
    this.sync = new SyncService(this.db, this.backend, this.emergency, this.clock);
    this.activation.setAfterChange(() => {
      void this.sync.flush().catch(() => undefined);
    });
  }

  get userId() {
    return this.db.userId;
  }

  getConfig(): OffgridConfig {
    return this.config;
  }

  /** Run on every launch: load, recover the session, catch up schedules, sync. */
  async start(): Promise<StartupReport> {
    await this.db.load();
    await this.emergency.ensureInitialized();
    const recovery = await this.sessions.recover();
    const evaluation = await this.schedules.evaluate();
    await this.schedules.syncNative().catch(() => undefined);
    void this.refreshRemote();
    return { recovery, scheduleStarted: evaluation.started.length, scheduleEnded: evaluation.ended.length };
  }

  /** Called every minute while the app is open and on resume. */
  async tick() {
    return this.schedules.evaluate();
  }

  async refreshRemote(): Promise<void> {
    if (!this.backend) return;
    try {
      this.config = mergeRemoteConfig(this.config, await this.backend.fetchConfig());
    } catch {
      // offline: keep current config
    }
    await this.sync.flush().catch(() => undefined);
  }

  async setTimezone(tz: string) {
    if (!isValidTimeZone(tz)) throw new OffgridError('VALIDATION_FAILED', 'Choose a valid timezone.');
    await this.db.transaction((doc) => {
      doc.settings.timezone = tz;
      enqueue(doc.outbox, 'upsert', 'user_settings', doc.userId, this.clock.now());
    });
  }

  async setTheme(pref: 'system' | 'light' | 'dark') {
    await this.db.transaction((doc) => {
      doc.settings.themePreference = pref;
      enqueue(doc.outbox, 'upsert', 'user_settings', doc.userId, this.clock.now());
    });
  }
}

export * from './types';
export * from './errors';
export * from './config';
