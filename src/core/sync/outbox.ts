import { newId } from '../clock';

export type SyncTable =
  | 'focus_modes'
  | 'mode_targets'
  | 'mode_versions'
  | 'schedules'
  | 'focus_sessions'
  | 'device_permissions'
  | 'user_settings';

export type OutboxEntry =
  | {
      id: string;
      kind: 'upsert';
      table: SyncTable;
      rowId: string;
      createdAt: string;
      attempts: number;
      lastError: string | null;
    }
  | {
      id: string;
      kind: 'delete';
      table: SyncTable;
      rowId: string;
      createdAt: string;
      attempts: number;
      lastError: string | null;
    }
  | {
      id: string;
      kind: 'emergency_unlock';
      /** The session the credit was spent on. */
      rowId: string;
      clientEventId: string;
      createdAt: string;
      attempts: number;
      lastError: string | null;
    };

/**
 * Queue a change for upload. Upserts store only the row id: the row is read
 * from the local document at upload time, so several edits collapse into one
 * upload of the latest state.
 */
export function enqueue(
  outbox: OutboxEntry[],
  kind: 'upsert' | 'delete',
  table: SyncTable,
  rowId: string,
  now: Date,
): void {
  // A delete supersedes pending upserts; an upsert after a queued upsert is redundant.
  for (let i = outbox.length - 1; i >= 0; i--) {
    const e = outbox[i];
    if (e.kind !== 'emergency_unlock' && e.table === table && e.rowId === rowId) {
      if (kind === 'delete' || e.kind === 'upsert') outbox.splice(i, 1);
    }
  }
  outbox.push({
    id: newId(),
    kind,
    table,
    rowId,
    createdAt: now.toISOString(),
    attempts: 0,
    lastError: null,
  });
}
