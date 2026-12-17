import type {
  DevicePermission,
  EmergencyUnlockEvent,
  EmergencyUnlockState,
  FocusMode,
  FocusSession,
  ModeTarget,
  ModeVersion,
  Schedule,
  UserSettings,
} from '../types';
import { OffgridError } from '../errors';
import type { OutboxEntry } from '../sync/outbox';

/** Minimal async key-value store (AsyncStorage in the app, memory in tests). */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  readonly data = new Map<string, string>();
  failWrites = false;
  async getItem(key: string) {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  async setItem(key: string, value: string) {
    if (this.failWrites) throw new Error('Simulated storage failure');
    this.data.set(key, value);
  }
  async removeItem(key: string) {
    this.data.delete(key);
  }
}

export interface ScheduleOccurrenceRecord {
  key: string;
  scheduleId: string;
  outcome: 'STARTED' | 'SKIPPED_ACTIVE_SESSION' | 'SKIPPED_FAILED';
  sessionId: string | null;
  recordedAt: string;
}

/** Everything the app stores for one user on this device. */
export interface UserDocument {
  schemaVersion: 1;
  userId: string;
  modes: FocusMode[];
  targets: ModeTarget[];
  modeVersions: ModeVersion[];
  schedules: Schedule[];
  sessions: FocusSession[];
  activeSessionId: string | null;
  emergency: EmergencyUnlockState | null;
  emergencyEvents: EmergencyUnlockEvent[];
  permissions: DevicePermission[];
  settings: UserSettings;
  occurrences: ScheduleOccurrenceRecord[];
  outbox: OutboxEntry[];
  lastSyncedAt: string | null;
}

export function emptyDocument(userId: string, timezone: string): UserDocument {
  return {
    schemaVersion: 1,
    userId,
    modes: [],
    targets: [],
    modeVersions: [],
    schedules: [],
    sessions: [],
    activeSessionId: null,
    emergency: null,
    emergencyEvents: [],
    permissions: [],
    settings: {
      timezone,
      strictMode: { enabled: false, acknowledgedAt: null, updatedAt: null },
      themePreference: 'system',
    },
    occurrences: [],
    outbox: [],
    lastSyncedAt: null,
  };
}

type Listener = (doc: Readonly<UserDocument>) => void;

/**
 * User-scoped local database. Data for each user lives under its own key, so
 * signing in as a different user on the same device never exposes the
 * previous user's modes or history.
 *
 * Writes are transactional: a transaction mutates a copy and the copy replaces
 * the current document only after it is persisted. If persistence fails,
 * nothing changes in memory either, which is what keeps credit counts and
 * session state consistent across crashes and restarts.
 */
export class LocalDatabase {
  private doc: UserDocument | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<Listener>();

  constructor(
    private readonly store: KeyValueStore,
    readonly userId: string,
    private readonly defaultTimezone: string,
  ) {
    if (!userId) throw new OffgridError('FORBIDDEN', 'A user id is required.');
  }

  static keyFor(userId: string): string {
    return `offgrid:v1:user:${userId}`;
  }

  async load(): Promise<Readonly<UserDocument>> {
    if (this.doc) return this.doc;
    const raw = await this.store.getItem(LocalDatabase.keyFor(this.userId));
    let doc = raw ? (JSON.parse(raw) as UserDocument) : emptyDocument(this.userId, this.defaultTimezone);
    if (doc.userId !== this.userId) {
      // Never surface data stored for someone else.
      doc = emptyDocument(this.userId, this.defaultTimezone);
    }
    this.doc = { ...emptyDocument(this.userId, this.defaultTimezone), ...doc };
    return this.doc;
  }

  get snapshot(): Readonly<UserDocument> {
    if (!this.doc) throw new Error('LocalDatabase.load() must be called first');
    return this.doc;
  }

  /** Run a mutation serially and persist it atomically. */
  transaction<T>(fn: (draft: UserDocument) => T | Promise<T>): Promise<T> {
    const run = async () => {
      await this.load();
      const draft = structuredCloneSafe(this.doc as UserDocument);
      const result = await fn(draft);
      try {
        await this.store.setItem(LocalDatabase.keyFor(this.userId), JSON.stringify(draft));
      } catch (e) {
        throw new OffgridError('PERSISTENCE_FAILED', 'Could not save changes on this device.', e);
      }
      this.doc = draft;
      this.emit();
      return result;
    };
    const next = this.queue.then(run, run);
    this.queue = next.catch(() => undefined);
    return next;
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit() {
    for (const l of this.listeners) l(this.doc as UserDocument);
  }
}

function structuredCloneSafe<T>(v: T): T {
  const sc = (globalThis as { structuredClone?: <X>(x: X) => X }).structuredClone;
  return sc ? sc(v) : (JSON.parse(JSON.stringify(v)) as T);
}
