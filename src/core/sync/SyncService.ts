import type { Clock } from '../clock';
import type { EmergencyUnlockService } from '../emergency/EmergencyUnlockService';
import type { LocalDatabase } from '../storage/LocalDatabase';
import { TABLE_PRIORITY, toRow } from './mapping';
import type { OutboxEntry, SyncTable } from './outbox';

export interface EmergencyBalance {
  initialCredits: number;
  remainingCredits: number;
  updatedAt: string;
}

/** What the app needs from the backend. Implemented by SupabaseBackend. */
export interface RemoteBackend {
  upsert(table: SyncTable, row: Record<string, unknown>): Promise<void>;
  delete(table: SyncTable, id: string): Promise<void>;
  consumeEmergencyUnlock(sessionId: string, clientEventId: string): Promise<EmergencyBalance>;
  fetchEmergencyBalance(): Promise<EmergencyBalance | null>;
  fetchConfig(): Promise<Record<string, unknown>>;
}

/** Thrown by a backend for errors that will not succeed on retry (e.g. a rejected row). */
export class PermanentSyncError extends Error {}

export interface SyncResult {
  uploaded: number;
  failed: number;
  remaining: number;
  offline: boolean;
  error: string | null;
}

const MAX_ATTEMPTS = 8;

/**
 * Offline-first sync. Every change is written locally first and queued in the
 * outbox; flush() uploads the queue when the backend is reachable. Network
 * errors stop the flush and leave the queue intact for the next attempt.
 */
export class SyncService {
  private flushing: Promise<SyncResult> | null = null;

  constructor(
    private readonly db: LocalDatabase,
    private readonly backend: RemoteBackend | null,
    private readonly emergency: EmergencyUnlockService,
    private readonly clock: Clock,
  ) {}

  get enabled(): boolean {
    return !!this.backend;
  }

  pendingCount(): number {
    return this.db.snapshot.outbox.length;
  }

  private rerun: Promise<SyncResult> | null = null;

  /**
   * Upload pending changes. Calls made while a flush is running share one
   * follow-up run, so changes queued mid-flush are never left behind.
   */
  flush(): Promise<SyncResult> {
    if (!this.flushing) {
      this.flushing = this.doFlush().finally(() => {
        this.flushing = null;
      });
      return this.flushing;
    }
    if (!this.rerun) {
      this.rerun = this.flushing.then(
        () => {
          this.rerun = null;
          return this.flush();
        },
        () => {
          this.rerun = null;
          return this.flush();
        },
      );
    }
    return this.rerun;
  }

  /**
   * Upload order:
   * 1. Deletes, children first. Running them before inserts keeps the server
   *    under its limits when a mode is replaced or targets are swapped.
   * 2. Upserts, parents first, so foreign keys resolve.
   * 3. Emergency unlocks, which reference an uploaded session.
   */
  private ordered(outbox: OutboxEntry[]): OutboxEntry[] {
    const rank = (t: SyncTable) => TABLE_PRIORITY.indexOf(t);
    const upserts = outbox.filter((e) => e.kind === 'upsert') as Extract<OutboxEntry, { kind: 'upsert' }>[];
    const emergencies = outbox.filter((e) => e.kind === 'emergency_unlock');
    const deletes = outbox.filter((e) => e.kind === 'delete') as Extract<OutboxEntry, { kind: 'delete' }>[];
    return [
      ...deletes.sort((a, b) => rank(b.table) - rank(a.table)),
      ...upserts.sort((a, b) => rank(a.table) - rank(b.table)),
      ...emergencies,
    ];
  }

  private async doFlush(): Promise<SyncResult> {
    await this.db.load();
    const backend = this.backend;
    const total = this.db.snapshot.outbox.length;
    if (!backend) return { uploaded: 0, failed: 0, remaining: total, offline: true, error: null };

    let uploaded = 0;
    let failed = 0;
    const done = new Set<string>();
    const errors = new Map<string, string>();
    let offline = false;
    let lastError: string | null = null;
    let balance: EmergencyBalance | null = null;

    for (const entry of this.ordered(this.db.snapshot.outbox)) {
      if (entry.attempts >= MAX_ATTEMPTS) continue;
      try {
        if (entry.kind === 'upsert') {
          const row = toRow(this.db.snapshot, entry.table, entry.rowId);
          if (row) await backend.upsert(entry.table, row);
        } else if (entry.kind === 'delete') {
          await backend.delete(entry.table, entry.rowId);
        } else {
          balance = await backend.consumeEmergencyUnlock(entry.rowId, entry.clientEventId);
        }
        done.add(entry.id);
        uploaded++;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        if (e instanceof PermanentSyncError) {
          errors.set(entry.id, lastError);
          failed++;
          continue;
        }
        offline = true;
        break;
      }
    }

    await this.db.transaction((doc) => {
      doc.outbox = doc.outbox
        .filter((e) => !done.has(e.id))
        .map((e) => (errors.has(e.id) ? { ...e, attempts: e.attempts + 1, lastError: errors.get(e.id) ?? null } : e));
      if (!offline) doc.lastSyncedAt = this.clock.now().toISOString();
    });

    if (!offline) {
      try {
        balance = (await backend.fetchEmergencyBalance()) ?? balance;
      } catch {
        // keep what the RPC returned
      }
      if (balance) await this.emergency.applyServerBalance(balance);
    }

    return { uploaded, failed, remaining: this.db.snapshot.outbox.length, offline, error: lastError };
  }
}
