import { LocalDatabase } from '../src/core/storage/LocalDatabase';
import { blockDraft, FakeBackend, makeApp, USER_A, USER_B } from './helpers';

describe('Focus analytics', () => {
  test('every metric comes from real session records', async () => {
    const { app, clock } = await makeApp();
    const study = await app.modes.create(blockDraft({ name: 'Study' }));
    const work = await app.modes.create(blockDraft({ name: 'Work' }));

    // 30 min study, completed
    const s1 = await app.activation.activate(study.id, 'REMOTE');
    clock.advanceMinutes(30);
    await app.activation.deactivate('APP');
    // 60 min work, emergency unlocked (cancelled)
    clock.advanceMinutes(10);
    const s2 = await app.activation.activate(work.id, 'REMOTE');
    clock.advanceMinutes(60);
    await app.sessions.emergencyUnlock();
    // Failed activation counts as zero
    (app.enforcement as unknown as { failNextApply: string }).failNextApply = 'boom';
    await app.activation.activate(work.id, 'REMOTE').catch(() => undefined);

    const a = app.analytics.summary();
    expect(a.totalFocusSeconds.value).toBe(90 * 60);
    expect(a.totalFocusSeconds.sessionIds.sort()).toEqual([s1.id, s2.id].sort());
    expect(a.sessionsCompleted).toEqual({ value: 1, sessionIds: [s1.id] });
    expect(a.sessionsCancelled).toEqual({ value: 1, sessionIds: [s2.id] });
    expect(a.sessionsFailed.value).toBe(1);
    expect(a.averageSessionSeconds.value).toBe(45 * 60);
    expect(a.byMode.map((m) => [m.name, m.seconds])).toEqual([
      ['Work', 3600],
      ['Study', 1800],
    ]);
    const today = a.daily[a.daily.length - 1];
    expect(today.seconds).toBe(90 * 60);
    expect(a.weekly.currentSeconds).toBe(90 * 60);
    expect(a.weekly.previousSeconds).toBe(0);
    expect(a.weekly.changePercent).toBeNull();
    expect(a.monthly.currentSeconds).toBe(90 * 60);
    expect(a.currentStreakDays).toBe(1);
    expect(app.analytics.sessionsByIds(a.sessionsCompleted.sessionIds)[0].id).toBe(s1.id);
  });

  test('an empty history yields zeros, not invented values', async () => {
    const { app } = await makeApp();
    const a = app.analytics.summary();
    expect(a.totalFocusSeconds.value).toBe(0);
    expect(a.daily.every((d) => d.seconds === 0)).toBe(true);
    expect(a.byMode).toEqual([]);
  });

  test('weekly comparison uses last week', async () => {
    const { app, clock } = await makeApp();
    const m = await app.modes.create(blockDraft());
    clock.set('2026-12-10T04:00:00Z'); // previous week (Thu)
    await app.activation.activate(m.id, 'REMOTE');
    clock.advanceMinutes(60);
    await app.activation.deactivate('APP');
    clock.set('2026-12-17T04:00:00Z');
    await app.activation.activate(m.id, 'REMOTE');
    clock.advanceMinutes(90);
    await app.activation.deactivate('APP');
    const a = app.analytics.summary();
    expect(a.weekly).toMatchObject({ currentSeconds: 5400, previousSeconds: 3600, changePercent: 50 });
  });
});

describe('Offline operation and sync', () => {
  test('everything works offline and uploads in dependency order when back online', async () => {
    const backend = new FakeBackend();
    backend.online = false;
    const { app } = await makeApp({ backend });
    const mode = await app.modes.create(blockDraft());
    await app.schedules.create({ modeId: mode.id, scheduleName: 'S', startTime: '10:00', endTime: '11:00', weekdays: [1], isEnabled: true });
    await app.activation.activate(mode.id, 'REMOTE');
    await app.sessions.emergencyUnlock();
    expect(app.emergency.remaining()).toBe(4);

    let r = await app.sync.flush();
    expect(r.offline).toBe(true);
    expect(app.sync.pendingCount()).toBeGreaterThan(0);

    backend.online = true;
    r = await app.sync.flush();
    expect(r.offline).toBe(false);
    expect(app.sync.pendingCount()).toBe(0);
    expect(backend.rows('focus_modes')).toHaveLength(1);
    expect(backend.rows('mode_targets')).toHaveLength(4);
    expect(backend.rows('schedules')).toHaveLength(1);
    const [session] = backend.rows('focus_sessions');
    expect(session).toMatchObject({ session_status: 'EMERGENCY_UNLOCKED', activation_source: 'REMOTE' });
    // Server spent one credit, and the device adopted the server balance.
    expect(backend.balance.remainingCredits).toBe(4);
    expect(app.emergency.remaining()).toBe(4);
  });

  test('retrying the emergency upload does not spend a second server credit', async () => {
    const backend = new FakeBackend();
    const { app } = await makeApp({ backend });
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    const { event } = await app.sessions.emergencyUnlock();
    await app.sync.flush();
    await backend.consumeEmergencyUnlock(event.sessionId, event.clientEventId);
    expect(backend.balance.remainingCredits).toBe(4);
  });

  test('server-side replenishment reaches the device on sync', async () => {
    const backend = new FakeBackend();
    const { app } = await makeApp({ backend });
    backend.balance = { initialCredits: 5, remainingCredits: 8, updatedAt: new Date().toISOString() };
    await app.sync.flush();
    expect(app.emergency.remaining()).toBe(8);
  });

  test('remote configuration overrides limits', async () => {
    const backend = new FakeBackend();
    backend.config = { max_modes_per_user: 3, max_targets_per_mode: 5 };
    const { app } = await makeApp({ backend });
    await app.refreshRemote();
    expect(app.getConfig()).toMatchObject({ maxModesPerUser: 3, maxTargetsPerMode: 5 });
  });

  test('deleted rows are deleted remotely', async () => {
    const backend = new FakeBackend();
    const { app } = await makeApp({ backend });
    const mode = await app.modes.create(blockDraft());
    await app.sync.flush();
    await app.modes.delete(mode.id);
    await app.sync.flush();
    expect(backend.rows('focus_modes')).toHaveLength(0);
  });
});

describe('User-data isolation on device', () => {
  test("one user's data is never visible to another user on the same device", async () => {
    const a = await makeApp({ userId: USER_A });
    await a.app.modes.create(blockDraft({ name: 'Private A' }));
    await a.app.activation.activate(a.app.modes.list()[0].mode.id, 'REMOTE');

    const b = await makeApp({ userId: USER_B, store: a.store });
    expect(b.app.modes.list()).toHaveLength(0);
    expect(b.app.sessions.history()).toHaveLength(0);
    expect(b.app.sessions.current()).toBeNull();
    expect(b.app.emergency.remaining()).toBe(5);
  });

  test('a document stored under the wrong key is not loaded', async () => {
    const a = await makeApp({ userId: USER_A });
    await a.app.modes.create(blockDraft());
    // Copy A's document into B's key (tampering or a bug).
    const raw = await a.store.getItem(LocalDatabase.keyFor(USER_A));
    await a.store.setItem(LocalDatabase.keyFor(USER_B), raw as string);
    const b = await makeApp({ userId: USER_B, store: a.store });
    expect(b.app.modes.list()).toHaveLength(0);
  });

  test('every synced row carries the owner id', async () => {
    const backend = new FakeBackend();
    const { app } = await makeApp({ userId: USER_A, backend });
    await app.modes.create(blockDraft());
    await app.sync.flush();
    for (const table of ['focus_modes', 'user_settings']) {
      for (const row of backend.rows(table)) expect(row.user_id).toBe(USER_A);
    }
  });
});
