/**
 * Database tests: run the Supabase migrations against a real PostgreSQL
 * server and verify limits, constraints and row level security.
 *
 * Requires OFFGRID_TEST_DATABASE_URL (a disposable database: the public and
 * auth schemas are dropped and recreated). Skipped when it is not set.
 *   OFFGRID_TEST_DATABASE_URL=postgres://user:pass@localhost:5432/offgrid_test npm run test:db
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { Client } from 'pg';

const URL = process.env.OFFGRID_TEST_DATABASE_URL;
const d = URL ? describe : describe.skip;

const A = '00000000-0000-4000-8000-00000000000a';
const B = '00000000-0000-4000-8000-00000000000b';
const root = join(__dirname, '..', '..', 'supabase');

let db: Client;

async function as<T>(role: 'authenticated' | 'anon' | 'service_role', uid: string | null, fn: () => Promise<T>): Promise<T> {
  await db.query('begin');
  try {
    await db.query(`set local role ${role}`);
    await db.query(`select set_config('request.jwt.claim.sub', $1, true)`, [uid ?? '']);
    const r = await fn();
    await db.query('commit');
    return r;
  } catch (e) {
    await db.query('rollback');
    throw e;
  }
}
const asUser = <T>(uid: string, fn: () => Promise<T>) => as('authenticated', uid, fn);
const q = (sql: string, params: unknown[] = []) => db.query(sql, params);

async function createMode(uid: string, name: string, extra: Record<string, unknown> = {}) {
  const r = await q(
    `insert into focus_modes (user_id, name, mode_type, icon, colour, allow_all_websites)
     values ($1, $2, $3, 'school', '#4F7DF3', $4) returning id`,
    [uid, name, extra.mode_type ?? 'BLOCK', extra.allow_all_websites ?? false],
  );
  return r.rows[0].id as string;
}

d('Supabase schema and row level security', () => {
  beforeAll(async () => {
    db = new Client({ connectionString: URL });
    await db.connect();
    await q('drop schema if exists public cascade; create schema public; drop schema if exists auth cascade;');
    await q(readFileSync(join(root, 'tests', 'supabase_shim.sql'), 'utf8'));
    for (const f of readdirSync(join(root, 'migrations')).sort()) {
      await q(readFileSync(join(root, 'migrations', f), 'utf8'));
    }
    await q('grant all on all tables in schema public to service_role; grant usage on all sequences in schema public to service_role;');
    await q(`insert into auth.users (id) values ($1), ($2)`, [A, B]);
  });

  afterAll(async () => {
    await db?.end();
  });

  test('new users get settings with Asia/Kolkata and five emergency credits', async () => {
    const r = await asUser(A, () => q('select * from get_emergency_balance()'));
    expect(r.rows[0]).toMatchObject({ initial_credits: 5, remaining_credits: 5 });
    const s = await asUser(A, () => q('select timezone from user_settings'));
    expect(s.rows).toEqual([{ timezone: 'Asia/Kolkata' }]);
  });

  test("users cannot read each other's data", async () => {
    const modeA = await asUser(A, () => createMode(A, 'A private'));
    await asUser(A, () => q(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', 'reddit.com')`, [modeA]));
    await asUser(A, () =>
      q(`insert into focus_sessions (user_id, mode_id, started_at, ended_at, session_status, activation_source, ending_reason, duration_seconds)
         values ($1, $2, now() - interval '1 hour', now(), 'COMPLETED', 'REMOTE', 'USER_ENDED', 3600)`, [A, modeA]),
    );
    await asUser(A, () =>
      q(`insert into schedules (user_id, mode_id, schedule_name, start_time, end_time, weekdays) values ($1, $2, 'S', '09:00', '10:00', '{1,2}')`, [A, modeA]),
    );

    const seen = await asUser(B, async () => ({
      modes: (await q('select id from focus_modes where not is_template')).rowCount,
      targets: (await q('select t.id from mode_targets t join focus_modes m on m.id = t.mode_id where not m.is_template')).rowCount,
      sessions: (await q('select id from focus_sessions')).rowCount,
      schedules: (await q('select id from schedules')).rowCount,
      settings: (await q('select user_id from user_settings')).rows,
      credits: (await q('select user_id from emergency_unlocks')).rows,
    }));
    expect(seen).toMatchObject({ modes: 0, targets: 0, sessions: 0, schedules: 0 });
    expect(seen.settings.every((r: { user_id: string }) => r.user_id === B)).toBe(true);
    expect(seen.credits.every((r: { user_id: string }) => r.user_id === B)).toBe(true);

    // B cannot change or delete A's rows either (RLS hides them, so 0 rows are affected).
    const upd = await asUser(B, () => q(`update focus_modes set name = 'hacked' where id = $1`, [modeA]));
    const del = await asUser(B, () => q(`delete from focus_modes where id = $1`, [modeA]));
    expect(upd.rowCount).toBe(0);
    expect(del.rowCount).toBe(0);
  });

  test("users cannot write rows for someone else or attach to someone else's mode", async () => {
    const modeA = await asUser(A, () => createMode(A, 'A target owner'));
    await expect(asUser(B, () => createMode(A, 'impersonation'))).rejects.toThrow(/row-level security/);
    await expect(
      asUser(B, () => q(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', 'x.com')`, [modeA])),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(B, () =>
        q(`insert into schedules (user_id, mode_id, schedule_name, start_time, weekdays) values ($1, $2, 'steal', '09:00', '{1}')`, [B, modeA]),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(B, () =>
        q(`insert into focus_sessions (user_id, mode_id, started_at, session_status, activation_source) values ($1, $2, now(), 'ACTIVE', 'REMOTE')`, [B, modeA]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  test('anonymous clients see nothing', async () => {
    await expect(as('anon', null, () => q('select * from focus_modes'))).rejects.toThrow(/permission denied/);
  });

  test('templates are readable by every user and writable by none', async () => {
    const r = await asUser(B, () => q('select template_key from focus_modes where is_template order by template_key'));
    expect(r.rows.map((x) => x.template_key)).toEqual([
      'custom', 'family', 'gym', 'reading', 'sleep', 'social_detox', 'study', 'work',
    ]);
    const targets = await asUser(B, () =>
      q(`select count(*)::int as n from mode_targets t join focus_modes m on m.id = t.mode_id where m.template_key = 'study'`),
    );
    expect(targets.rows[0].n).toBe(15);
    const upd = await asUser(B, () => q(`update focus_modes set name = 'mine' where is_template`));
    expect(upd.rowCount).toBe(0);
    await expect(
      asUser(B, () => q(`insert into focus_modes (user_id, name, mode_type, icon, colour, is_template) values (null, 't', 'BLOCK', 'x', '#000000', true)`)),
    ).rejects.toThrow();
  });

  test('a user can have at most 10 modes, and the limit is configurable', async () => {
    const C = '00000000-0000-4000-8000-00000000000c';
    await q(`insert into auth.users (id) values ($1)`, [C]);
    for (let i = 0; i < 10; i++) await asUser(C, () => createMode(C, `Mode ${i}`));
    await expect(asUser(C, () => createMode(C, 'Eleven'))).rejects.toThrow(/MODE_LIMIT_REACHED/);
    await q(`update app_config set value = '11' where key = 'max_modes_per_user'`);
    await asUser(C, () => createMode(C, 'Eleven'));
    await q(`update app_config set value = '10' where key = 'max_modes_per_user'`);
  });

  test('mode names are unique per user (case-insensitive)', async () => {
    await asUser(B, () => createMode(B, 'Unique Name'));
    await expect(asUser(B, () => createMode(B, 'unique name'))).rejects.toThrow(/duplicate key/);
  });

  test('a mode can have at most 50 apps and websites combined', async () => {
    const mode = await asUser(B, () => createMode(B, 'Fifty'));
    await asUser(B, async () => {
      for (let i = 0; i < 25; i++) {
        await q(`insert into mode_targets (mode_id, target_type, package_name, application_name) values ($1, 'APP', $2, $3)`, [mode, `com.example.app${i}`, `App ${i}`]);
        await q(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', $2)`, [mode, `site${i}.com`]);
      }
    });
    await expect(
      asUser(B, () => q(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', 'one-more.com')`, [mode])),
    ).rejects.toThrow(/TARGET_LIMIT_REACHED/);
  });

  test('target shape, domain format and duplicates are validated', async () => {
    const mode = await asUser(B, () => createMode(B, 'Shapes'));
    const ins = (sql: string, p: unknown[]) => asUser(B, () => q(sql, p));
    await expect(ins(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', 'Not A Domain')`, [mode])).rejects.toThrow(/check constraint/);
    await expect(ins(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'APP', 'x.com')`, [mode])).rejects.toThrow(/app_target_shape/);
    await ins(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', 'youtube.com')`, [mode]);
    await expect(ins(`insert into mode_targets (mode_id, target_type, domain) values ($1, 'WEBSITE', 'youtube.com')`, [mode])).rejects.toThrow(/duplicate key/);
    await expect(
      asUser(B, () => q(`insert into focus_modes (user_id, name, mode_type, icon, colour, allow_all_websites) values ($1, 'bad', 'BLOCK', 'x', '#000000', true)`, [B])),
    ).rejects.toThrow(/allow_all_only_in_allow_mode/);
  });

  test('schedules validate weekdays, times and timezone', async () => {
    const mode = await asUser(B, () => createMode(B, 'Sched'));
    const ins = (cols: string) =>
      asUser(B, () => q(`insert into schedules (user_id, mode_id, schedule_name, start_time, end_time, weekdays, timezone) values ($1, $2, ${cols})`, [B, mode]));
    await ins(`'Good', '23:00', '07:00', '{0,6}', 'Asia/Kolkata'`);
    await expect(ins(`'Bad day', '09:00', '10:00', '{7}', 'Asia/Kolkata'`)).rejects.toThrow(/check constraint/);
    await expect(ins(`'Same', '09:00', '09:00', '{1}', 'Asia/Kolkata'`)).rejects.toThrow(/end_differs_from_start/);
    await expect(ins(`'TZ', '09:00', '10:00', '{1}', 'Mars/Base'`)).rejects.toThrow(/INVALID_TIMEZONE/);
  });

  test('one live session per user; manual sessions cannot carry a planned end', async () => {
    const mode = await asUser(B, () => createMode(B, 'Live'));
    const insert = (status: string, source = 'REMOTE', planned: string | null = null) =>
      asUser(B, () =>
        q(`insert into focus_sessions (user_id, mode_id, started_at, session_status, activation_source, planned_end_at) values ($1, $2, now(), $3, $4, $5) returning id`,
          [B, mode, status, source, planned]),
      );
    const live = await insert('ACTIVE');
    await expect(insert('ACTIVATING')).rejects.toThrow(/focus_sessions_one_live_per_user/);
    await asUser(B, () =>
      q(`update focus_sessions set session_status = 'COMPLETED', ended_at = now(), ending_reason = 'USER_ENDED', duration_seconds = 0 where id = $1`, [live.rows[0].id]),
    );
    await expect(insert('ACTIVE', 'REMOTE', new Date(Date.now() + 3600e3).toISOString())).rejects.toThrow(/planned_end_only_for_schedules/);
  });

  test('finished sessions are immutable and cannot be deleted', async () => {
    const mode = await asUser(B, () => createMode(B, 'History'));
    const r = await asUser(B, () =>
      q(`insert into focus_sessions (user_id, mode_id, started_at, ended_at, session_status, activation_source, ending_reason, duration_seconds)
         values ($1, $2, now() - interval '10 minutes', now(), 'COMPLETED', 'REMOTE', 'USER_ENDED', 600) returning id`, [B, mode]),
    );
    const id = r.rows[0].id;
    await expect(asUser(B, () => q(`update focus_sessions set duration_seconds = 99999 where id = $1`, [id]))).rejects.toThrow(/SESSION_FINISHED/);
    await expect(asUser(B, () => q(`delete from focus_sessions where id = $1`, [id]))).rejects.toThrow(/permission denied/);
  });

  test('emergency credits: idempotent spending, ownership checks, no direct edits', async () => {
    const mode = await asUser(A, () => createMode(A, 'Emergency'));
    const s = await asUser(A, () =>
      q(`insert into focus_sessions (user_id, mode_id, started_at, ended_at, session_status, activation_source, ending_reason, duration_seconds)
         values ($1, $2, now() - interval '5 minutes', now(), 'EMERGENCY_UNLOCKED', 'REMOTE', 'EMERGENCY_UNLOCK', 300) returning id`, [A, mode]),
    );
    const sid = s.rows[0].id;
    const spend = () => asUser(A, () => q(`select * from consume_emergency_unlock($1, $2)`, [sid, `emergency:${sid}`]));
    expect((await spend()).rows[0].remaining_credits).toBe(4);
    expect((await spend()).rows[0].remaining_credits).toBe(4); // retried: no second spend
    const events = await asUser(A, () => q('select credits_before, credits_after from emergency_unlock_events'));
    expect(events.rows).toEqual([{ credits_before: 5, credits_after: 4 }]);

    // B cannot spend against A's session.
    await expect(asUser(B, () => q(`select * from consume_emergency_unlock($1, 'x')`, [sid]))).rejects.toThrow(/FORBIDDEN/);
    // Nobody can edit balances directly.
    await expect(asUser(A, () => q(`update emergency_unlocks set remaining_credits = 999`))).rejects.toThrow(/permission denied/);
    await expect(asUser(A, () => q(`insert into emergency_unlock_events (user_id, client_event_id, credits_before, credits_after) values ($1, 'fake', 1, 0)`, [A]))).rejects.toThrow(/permission denied/);
  });

  test('credits run out', async () => {
    const D = '00000000-0000-4000-8000-00000000000d';
    await q(`insert into auth.users (id) values ($1)`, [D]);
    for (let i = 0; i < 5; i++) await asUser(D, () => q(`select * from consume_emergency_unlock(null, $1)`, [`e${i}`]));
    await expect(asUser(D, () => q(`select * from consume_emergency_unlock(null, 'e5')`))).rejects.toThrow(/NO_EMERGENCY_CREDITS/);
  });

  test('only the service role can grant credits, idempotently per reference', async () => {
    await expect(asUser(A, () => q(`select grant_emergency_credits($1, 5, 'free')`, [A]))).rejects.toThrow(/permission denied/);
    const r1 = await as('service_role', null, () => q(`select grant_emergency_credits($1, 3, 'support', 'ticket-1') as n`, [B]));
    const r2 = await as('service_role', null, () => q(`select grant_emergency_credits($1, 3, 'support', 'ticket-1') as n`, [B]));
    expect(r1.rows[0].n).toBe(8);
    expect(r2.rows[0].n).toBe(8);
    const grants = await asUser(B, () => q('select amount, reason from emergency_credit_grants'));
    expect(grants.rows).toEqual([{ amount: 3, reason: 'support' }]);
  });

  test('strict mode requires an acknowledgement', async () => {
    await expect(asUser(B, () => q(`update user_settings set strict_mode_enabled = true where user_id = $1`, [B]))).rejects.toThrow(/strict_requires_ack/);
    await asUser(B, () => q(`update user_settings set strict_mode_enabled = true, strict_mode_acknowledged_at = now() where user_id = $1`, [B]));
  });

  test('deleting a mode keeps session history (mode_id becomes null)', async () => {
    const mode = await asUser(B, () => createMode(B, 'Delete me'));
    await asUser(B, () =>
      q(`insert into focus_sessions (user_id, mode_id, mode_snapshot, started_at, ended_at, session_status, activation_source, ending_reason, duration_seconds)
         values ($1, $2, '{"name":"Delete me"}', now() - interval '1 minute', now(), 'COMPLETED', 'REMOTE', 'USER_ENDED', 60)`, [B, mode]),
    );
    await asUser(B, () => q(`delete from focus_modes where id = $1`, [mode]));
    const r = await asUser(B, () => q(`select mode_id, mode_snapshot->>'name' as name from focus_sessions where mode_snapshot->>'name' = 'Delete me'`));
    expect(r.rows).toEqual([{ mode_id: null, name: 'Delete me' }]);
  });
});
