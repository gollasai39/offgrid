import type { OffgridConfig } from '../config';
import { type Clock, newId } from '../clock';
import { OffgridError } from '../errors';
import type { LocalDatabase, UserDocument } from '../storage/LocalDatabase';
import { enqueue } from '../sync/outbox';
import { findTemplate } from '../templates';
import type { AppSelection, FocusMode, ModeDraft, ModeTarget, ModeVersion } from '../types';
import { validateModeDraft } from './validation';

export type ModeSort = 'name' | 'lastUsed' | 'created' | 'targets';

export interface ModeSummary {
  mode: FocusMode;
  appCount: number;
  websiteCount: number;
  targetCount: number;
  scheduleCount: number;
  enabledScheduleCount: number;
  isEnforcing: boolean;
}

const ACTIVE_STATES = new Set(['ACTIVATING', 'ACTIVE', 'UNLOCK_REQUESTED']);

export function activeSessionOf(doc: Readonly<UserDocument>) {
  if (!doc.activeSessionId) return null;
  const s = doc.sessions.find((x) => x.id === doc.activeSessionId);
  return s && ACTIVE_STATES.has(s.sessionStatus) ? s : null;
}

export class ModeService {
  constructor(
    private readonly db: LocalDatabase,
    private readonly getConfig: () => OffgridConfig,
    private readonly clock: Clock,
  ) {}

  // ---------- Queries ----------

  list(opts: { search?: string; sort?: ModeSort } = {}): ModeSummary[] {
    const doc = this.db.snapshot;
    const active = activeSessionOf(doc);
    const q = (opts.search ?? '').trim().toLowerCase();
    const summaries = doc.modes
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q))
      .map((mode) => {
        const targets = doc.targets.filter((t) => t.modeId === mode.id);
        const appCount = targets.filter((t) => t.targetType === 'APP').length;
        const websiteCount = targets.filter((t) => t.targetType === 'WEBSITE').length;
        const schedules = doc.schedules.filter((s) => s.modeId === mode.id);
        return {
          mode,
          appCount,
          websiteCount,
          targetCount: appCount + websiteCount,
          scheduleCount: schedules.length,
          enabledScheduleCount: schedules.filter((s) => s.isEnabled).length,
          isEnforcing: active?.modeId === mode.id,
        };
      });
    const sort = opts.sort ?? 'lastUsed';
    const byName = (a: ModeSummary, b: ModeSummary) => a.mode.name.localeCompare(b.mode.name);
    summaries.sort((a, b) => {
      switch (sort) {
        case 'name':
          return byName(a, b);
        case 'created':
          return b.mode.createdAt.localeCompare(a.mode.createdAt) || byName(a, b);
        case 'targets':
          return b.targetCount - a.targetCount || byName(a, b);
        case 'lastUsed':
        default:
          return (b.mode.lastUsedAt ?? '').localeCompare(a.mode.lastUsedAt ?? '') || byName(a, b);
      }
    });
    return summaries;
  }

  get(modeId: string): { mode: FocusMode; targets: ModeTarget[] } {
    const doc = this.db.snapshot;
    const mode = doc.modes.find((m) => m.id === modeId);
    if (!mode) throw new OffgridError('MODE_NOT_FOUND', 'That mode no longer exists.');
    return { mode, targets: doc.targets.filter((t) => t.modeId === modeId) };
  }

  /** Draft that reproduces an existing mode, used by the editor and duplicate. */
  toDraft(modeId: string): ModeDraft {
    const { mode, targets } = this.get(modeId);
    return {
      name: mode.name,
      description: mode.description,
      modeType: mode.modeType,
      icon: mode.icon,
      colour: mode.colour,
      allowAllWebsites: mode.allowAllWebsites,
      templateKey: mode.templateKey,
      apps: targets
        .filter((t) => t.targetType === 'APP')
        .map((t) => ({
          packageName: t.packageName,
          bundleId: t.bundleId,
          appToken: t.appToken,
          applicationName: t.applicationName ?? t.packageName ?? '',
          category: t.category,
        })),
      websites: targets.filter((t) => t.targetType === 'WEBSITE').map((t) => t.domain as string),
    };
  }

  /** Draft from a template, pre-selecting only the suggested apps that are installed. */
  draftFromTemplate(key: string, installed?: { packageName?: string | null; bundleId?: string | null }[]): ModeDraft {
    const t = findTemplate(key);
    if (!t) throw new OffgridError('MODE_NOT_FOUND', 'Unknown template.');
    const installedKeys = installed ? new Set(installed.map((a) => a.packageName ?? a.bundleId)) : null;
    return {
      name: t.name,
      description: t.description,
      modeType: t.modeType,
      icon: t.icon,
      colour: t.colour,
      allowAllWebsites: t.allowAllWebsites,
      templateKey: t.key,
      apps: t.suggestedApps.filter((a) => !installedKeys || installedKeys.has(a.packageName ?? a.bundleId)),
      websites: [...t.suggestedWebsites],
    };
  }

  versions(modeId: string): ModeVersion[] {
    return this.db.snapshot.modeVersions
      .filter((v) => v.modeId === modeId)
      .sort((a, b) => b.version - a.version);
  }

  canCreateMore(): boolean {
    return this.db.snapshot.modes.length < this.getConfig().maxModesPerUser;
  }

  // ---------- Mutations ----------

  async create(draft: ModeDraft): Promise<FocusMode> {
    const config = this.getConfig();
    const v = validateModeDraft(draft, config);
    if (!v.ok) throw new OffgridError('VALIDATION_FAILED', firstError(v.issues), v.issues);
    return this.db.transaction((doc) => {
      if (doc.modes.length >= config.maxModesPerUser) {
        throw new OffgridError(
          'MODE_LIMIT_REACHED',
          `You can have up to ${config.maxModesPerUser} modes. Delete one to make room.`,
        );
      }
      const now = this.clock.now().toISOString();
      const mode: FocusMode = {
        id: newId(),
        userId: doc.userId,
        name: uniqueName(v.normalized.name, doc.modes.map((m) => m.name)),
        description: v.normalized.description,
        modeType: v.normalized.modeType,
        icon: v.normalized.icon,
        colour: v.normalized.colour,
        isTemplate: false,
        isActive: false,
        allowAllWebsites: v.normalized.allowAllWebsites,
        templateKey: v.normalized.templateKey,
        version: 1,
        lastUsedAt: null,
        createdAt: now,
        updatedAt: now,
      };
      doc.modes.push(mode);
      this.writeTargets(doc, mode.id, v.normalized.apps, v.normalized.websites, now);
      enqueue(doc.outbox, 'upsert', 'focus_modes', mode.id, this.clock.now());
      return mode;
    });
  }

  /**
   * Save an edited mode. The previous configuration is kept in modeVersions.
   * A mode that is being enforced cannot change until its session ends.
   */
  async update(modeId: string, draft: ModeDraft, expectedVersion?: number): Promise<FocusMode> {
    const config = this.getConfig();
    const v = validateModeDraft(draft, config);
    if (!v.ok) throw new OffgridError('VALIDATION_FAILED', firstError(v.issues), v.issues);
    return this.db.transaction((doc) => {
      const mode = this.requireEditable(doc, modeId);
      if (expectedVersion !== undefined && mode.version !== expectedVersion) {
        throw new OffgridError(
          'VALIDATION_FAILED',
          'This mode changed since you opened it. Reopen it to see the latest version.',
        );
      }
      const now = this.clock.now();
      const iso = now.toISOString();
      this.snapshotVersion(doc, mode, iso);
      Object.assign(mode, {
        name: uniqueName(v.normalized.name, doc.modes.filter((m) => m.id !== modeId).map((m) => m.name)),
        description: v.normalized.description,
        modeType: v.normalized.modeType,
        icon: v.normalized.icon,
        colour: v.normalized.colour,
        allowAllWebsites: v.normalized.allowAllWebsites,
        version: mode.version + 1,
        updatedAt: iso,
      });
      for (const t of doc.targets.filter((t) => t.modeId === modeId)) {
        enqueue(doc.outbox, 'delete', 'mode_targets', t.id, now);
      }
      doc.targets = doc.targets.filter((t) => t.modeId !== modeId);
      this.writeTargets(doc, modeId, v.normalized.apps, v.normalized.websites, iso);
      enqueue(doc.outbox, 'upsert', 'focus_modes', modeId, now);
      return { ...mode };
    });
  }

  /** Partial edits (rename, icon, colour, type) go through the same validated path. */
  async patch(
    modeId: string,
    changes: Partial<Pick<ModeDraft, 'name' | 'description' | 'icon' | 'colour' | 'modeType' | 'allowAllWebsites'>>,
  ): Promise<FocusMode> {
    const draft = { ...this.toDraft(modeId), ...changes };
    return this.update(modeId, draft);
  }

  async rename(modeId: string, name: string) {
    return this.patch(modeId, { name });
  }

  async addTargets(modeId: string, add: { apps?: AppSelection[]; websites?: string[] }) {
    const d = this.toDraft(modeId);
    return this.update(modeId, {
      ...d,
      apps: [...d.apps, ...(add.apps ?? [])],
      websites: [...d.websites, ...(add.websites ?? [])],
    });
  }

  async removeTargets(modeId: string, remove: { appKeys?: string[]; websites?: string[] }) {
    const d = this.toDraft(modeId);
    const appKeys = new Set(remove.appKeys ?? []);
    const sites = new Set(remove.websites ?? []);
    return this.update(modeId, {
      ...d,
      apps: d.apps.filter((a) => !appKeys.has(a.packageName ?? a.bundleId ?? a.appToken ?? '')),
      websites: d.websites.filter((w) => !sites.has(w)),
    });
  }

  async duplicate(modeId: string): Promise<FocusMode> {
    const d = this.toDraft(modeId);
    return this.create({ ...d, name: `${d.name} copy` });
  }

  /** Restore an earlier configuration (saved as a new version). */
  async restoreVersion(modeId: string, version: number): Promise<FocusMode> {
    const v = this.versions(modeId).find((x) => x.version === version);
    if (!v) throw new OffgridError('MODE_NOT_FOUND', 'That version is no longer available.');
    const { mode, targets } = v.snapshot;
    return this.update(modeId, {
      name: mode.name,
      description: mode.description,
      modeType: mode.modeType,
      icon: mode.icon,
      colour: mode.colour,
      allowAllWebsites: mode.allowAllWebsites,
      apps: targets
        .filter((t) => t.targetType === 'APP')
        .map((t) => ({ ...t, applicationName: t.applicationName ?? '' })),
      websites: targets.filter((t) => t.targetType === 'WEBSITE').map((t) => t.domain as string),
    });
  }

  /** Delete a mode and its targets. Schedules that use it are deleted too. */
  async delete(modeId: string): Promise<void> {
    await this.db.transaction((doc) => {
      this.requireEditable(doc, modeId);
      const now = this.clock.now();
      for (const t of doc.targets.filter((t) => t.modeId === modeId)) {
        enqueue(doc.outbox, 'delete', 'mode_targets', t.id, now);
      }
      for (const s of doc.schedules.filter((s) => s.modeId === modeId)) {
        enqueue(doc.outbox, 'delete', 'schedules', s.id, now);
      }
      doc.targets = doc.targets.filter((t) => t.modeId !== modeId);
      doc.schedules = doc.schedules.filter((s) => s.modeId !== modeId);
      doc.modeVersions = doc.modeVersions.filter((v) => v.modeId !== modeId);
      doc.modes = doc.modes.filter((m) => m.id !== modeId);
      enqueue(doc.outbox, 'delete', 'focus_modes', modeId, now);
    });
  }

  // ---------- Internals ----------

  private requireEditable(doc: UserDocument, modeId: string): FocusMode {
    const mode = doc.modes.find((m) => m.id === modeId);
    if (!mode) throw new OffgridError('MODE_NOT_FOUND', 'That mode no longer exists.');
    if (mode.isTemplate) throw new OffgridError('TEMPLATE_READ_ONLY', 'Templates cannot be changed.');
    const active = activeSessionOf(doc);
    if (active && active.modeId === modeId) {
      throw new OffgridError(
        'MODE_LOCKED',
        'This mode is running right now. End the focus session before changing or deleting it.',
      );
    }
    return mode;
  }

  private snapshotVersion(doc: UserDocument, mode: FocusMode, iso: string) {
    const version: ModeVersion = {
      id: newId(),
      modeId: mode.id,
      version: mode.version,
      snapshot: { mode: { ...mode }, targets: doc.targets.filter((t) => t.modeId === mode.id) },
      createdAt: iso,
    };
    doc.modeVersions.push(version);
    // Keep the 10 most recent versions per mode on device.
    const mine = doc.modeVersions.filter((v) => v.modeId === mode.id).sort((a, b) => b.version - a.version);
    const drop = new Set(mine.slice(10).map((v) => v.id));
    doc.modeVersions = doc.modeVersions.filter((v) => !drop.has(v.id));
    enqueue(doc.outbox, 'upsert', 'mode_versions', version.id, this.clock.now());
  }

  private writeTargets(doc: UserDocument, modeId: string, apps: AppSelection[], websites: string[], iso: string) {
    const now = this.clock.now();
    for (const a of apps) {
      const t: ModeTarget = {
        id: newId(),
        modeId,
        targetType: 'APP',
        packageName: a.packageName ?? null,
        bundleId: a.bundleId ?? null,
        appToken: a.appToken ?? null,
        applicationName: a.applicationName,
        category: a.category ?? 'OTHER',
        domain: null,
        createdAt: iso,
      };
      doc.targets.push(t);
      enqueue(doc.outbox, 'upsert', 'mode_targets', t.id, now);
    }
    for (const domain of websites) {
      const t: ModeTarget = {
        id: newId(),
        modeId,
        targetType: 'WEBSITE',
        packageName: null,
        bundleId: null,
        appToken: null,
        applicationName: null,
        category: null,
        domain,
        createdAt: iso,
      };
      doc.targets.push(t);
      enqueue(doc.outbox, 'upsert', 'mode_targets', t.id, now);
    }
  }
}

function firstError(issues: { severity: string; message: string }[]): string {
  return issues.find((i) => i.severity === 'error')?.message ?? 'Check the highlighted fields.';
}

/** "Study Mode" -> "Study Mode 2" when the name is taken (case-insensitive). */
export function uniqueName(name: string, taken: string[]): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(name.toLowerCase())) return name;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${name} ${i}`;
    if (!lower.has(candidate.toLowerCase())) return candidate;
  }
  return `${name} ${Date.now()}`;
}
