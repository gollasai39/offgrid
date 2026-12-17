import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { SyncTable } from '../core/sync/outbox';
import { type EmergencyBalance, PermanentSyncError, type RemoteBackend } from '../core/sync/SyncService';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && anonKey
    ? createClient(url, anonKey, {
        auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      })
    : null;

const CONFLICT: Partial<Record<SyncTable, string>> = {
  user_settings: 'user_id',
  device_permissions: 'user_id,permission_name',
};

/** Postgres/PostgREST errors that will not succeed on retry. */
function classify(error: { code?: string; message: string }): Error {
  const permanent = error.code && /^(22|23|42|P0)/.test(error.code);
  return permanent ? new PermanentSyncError(error.message) : new Error(error.message);
}

export class SupabaseBackend implements RemoteBackend {
  constructor(private readonly client: SupabaseClient) {}

  async upsert(table: SyncTable, row: Record<string, unknown>) {
    const { error } = await this.client.from(table).upsert(row, { onConflict: CONFLICT[table] ?? 'id' });
    if (error) throw classify(error);
  }

  async delete(table: SyncTable, id: string) {
    const { error } = await this.client.from(table).delete().eq(table === 'user_settings' ? 'user_id' : 'id', id);
    if (error) throw classify(error);
  }

  async consumeEmergencyUnlock(sessionId: string, clientEventId: string): Promise<EmergencyBalance> {
    const { data, error } = await this.client.rpc('consume_emergency_unlock', {
      p_session_id: sessionId,
      p_client_event_id: clientEventId,
    });
    if (error) throw classify(error);
    return toBalance(Array.isArray(data) ? data[0] : data);
  }

  async fetchEmergencyBalance(): Promise<EmergencyBalance | null> {
    const { data, error } = await this.client.rpc('get_emergency_balance');
    if (error) throw classify(error);
    const row = Array.isArray(data) ? data[0] : data;
    return row ? toBalance(row) : null;
  }

  async fetchConfig(): Promise<Record<string, unknown>> {
    const { data, error } = await this.client.from('app_config').select('key, value');
    if (error) throw classify(error);
    return Object.fromEntries((data ?? []).map((r: { key: string; value: unknown }) => [r.key, r.value]));
  }
}

function toBalance(r: { initial_credits: number; remaining_credits: number; updated_at: string }): EmergencyBalance {
  return { initialCredits: r.initial_credits, remainingCredits: r.remaining_credits, updatedAt: r.updated_at };
}

/** Sign in anonymously when Supabase is configured; returns the user id or null for local-only mode. */
export async function ensureSignedIn(): Promise<string | null> {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  if (data.session?.user) return data.session.user.id;
  const { data: signIn, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  return signIn.user?.id ?? null;
}
