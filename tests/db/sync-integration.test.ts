/**
 * End-to-end: the app's offline outbox uploads into the real schema, as the
 * signed-in user, through row level security. Proves the client row mapping
 * matches the migrations. Requires OFFGRID_TEST_DATABASE_URL (see rls.test.ts);
 * run after rls.test.ts has created the schema (jest runs files in band via npm run test:db).
 */
import { Client } from 'pg';
import type { RemoteBackend } from '../../src/core/sync/SyncService';
import { PermanentSyncError } from '../../src/core/sync/SyncService';
import type { SyncTable } from '../../src/core/sync/outbox';
import { blockDraft, makeApp } from '../helpers';

const URL = process.env.OFFGRID_TEST_DATABASE_URL;
const d = URL ? describe : describe.skip;
const USER = '00000000-0000-4000-8000-0000000000e1';

const CONFLICT: Partial<Record<SyncTable, string>> = {
  user_settings: 'user_id',
  device_permissions: 'user_id, permission_name',
};
const JSON_COLS = new Set(['snapshot', 'mode_snapshot']);

class PgBackend implements RemoteBackend {
  constructor(private db: Client, private uid: string) {}
  private async asUser<T>(fn: () => Promise<T>): Promise<T> {
    await this.db.query('begin');
    try {
      await this.db.query('set local role authenticated');
      await this.db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [this.uid]);
      const r = await fn();
      await this.db.query('commit');
      return r;
    } catch (e) {
      await this.db.query('rollback');
      throw new PermanentSyncError((e as Error).message);
    }
  }
  async upsert(table: SyncTable, row: Record<string, unknown>) {
    const cols = Object.keys(row);
    const vals = cols.map((c) => (JSON_COLS.has(c) ? JSON.stringify(row[c]) : row[c]));
    const conflict = CONFLICT[table] ?? 'id';
    const sql = `insert into ${table} (${cols.join(',')}) values (${cols.map((_, i) => `$${i + 1}`).join(',')})
      on conflict (${conflict}) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(',')}`;
    await this.asUser(() => this.db.query(sql, vals));
  }
  async delete(table: SyncTable, id: string) {
    const key = table === 'user_settings' ? 'user_id' : 'id';
    await this.asUser(() => this.db.query(`delete from ${table} where ${key} = $1`, [id]));
  }
  async consumeEmergencyUnlock(sessionId: string, clientEventId: string) {
    const r = await this.asUser(() => this.db.query('select * from consume_emergency_unlock($1, $2)', [sessionId, clientEventId]));
    return map(r.rows[0]);
  }
  async fetchEmergencyBalance() {
    const r = await this.asUser(() => this.db.query('select * from get_emergency_balance()'));
    return r.rows[0] ? map(r.rows[0]) : null;
  }
  async fetchConfig() {
    const r = await this.asUser(() => this.db.query('select key, value from app_config'));
    return Object.fromEntries(r.rows.map((x) => [x.key, x.value]));
  }
}
const map = (r: { initial_credits: number; remaining_credits: number; updated_at: Date }) => ({
  initialCredits: r.initial_credits,
  remainingCredits: r.remaining_credits,
  updatedAt: new Date(r.updated_at).toISOString(),
});

d('Outbox sync into the real schema', () => {
  let db: Client;
  beforeAll(async () => {
    db = new Client({ connectionString: URL });
    await db.connect();
    await db.query('insert into auth.users (id) values ($1) on conflict do nothing', [USER]);
  });
  afterAll(async () => db?.end());

  test('modes, edits, schedules, sessions, deletes and emergency unlocks upload cleanly', async () => {
    const backend = new PgBackend(db, USER);
    const { app, clock } = await makeApp({ userId: USER, backend });
    const mode = await app.modes.create(blockDraft());
    const other = await app.modes.create(blockDraft({ name: 'Other', websites: ['reddit.com'] }));
    await app.modes.update(mode.id, blockDraft({ name: 'Deep Work v2', websites: ['x.com', 'reddit.com'] }));
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Mornings', startTime: '10:00', endTime: '11:00', weekdays: [1, 4], isEnabled: true });
    await app.strict.setEnabled(true, { acknowledgedWarning: true });
    await app.permissions.refresh();
    await app.activation.activate(mode.id, 'REMOTE');
    clock.advanceMinutes(15);
    await app.sessions.emergencyUnlock();
    await app.strict.setEnabled(false);
    await app.activation.activate(other.id, 'REMOTE');
    clock.advanceMinutes(5);
    await app.activation.deactivate('APP');
    await app.modes.delete(other.id);

    const r = await app.sync.flush();
    expect(r).toMatchObject({ offline: false, failed: 0, remaining: 0 });

    const asUser = async (sql: string) => {
      await db.query('begin');
      await db.query('set local role authenticated');
      await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [USER]);
      const res = await db.query(sql);
      await db.query('commit');
      return res.rows;
    };
    expect(await asUser('select name, version from focus_modes where not is_template')).toEqual([{ name: 'Deep Work v2', version: 2 }]);
    expect((await asUser('select t.domain from mode_targets t join focus_modes m on m.id = t.mode_id where t.domain is not null and not m.is_template order by t.domain')).map((x) => x.domain)).toEqual(['reddit.com', 'x.com']);
    expect(await asUser('select count(*)::int as n from mode_versions')).toEqual([{ n: 1 }]);
    expect(await asUser('select schedule_name, start_time::text, weekdays from schedules')).toEqual([
      { schedule_name: 'Mornings', start_time: '10:00:00', weekdays: [1, 4] },
    ]);
    const sessions = await asUser('select session_status, ending_reason, duration_seconds, mode_id is null as orphan from focus_sessions order by started_at');
    expect(sessions).toEqual([
      { session_status: 'EMERGENCY_UNLOCKED', ending_reason: 'EMERGENCY_UNLOCK', duration_seconds: 900, orphan: false },
      { session_status: 'COMPLETED', ending_reason: 'USER_ENDED', duration_seconds: 300, orphan: true },
    ]);
    expect(await asUser('select remaining_credits from emergency_unlocks')).toEqual([{ remaining_credits: 4 }]);
    expect(app.emergency.remaining()).toBe(4);
    expect(await asUser('select permission_name, permission_status from device_permissions')).toEqual([
      { permission_name: 'SIMULATED_BLOCKING', permission_status: 'GRANTED' },
    ]);
  });
});
