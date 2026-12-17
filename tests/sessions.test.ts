import { MockEnforcementEngine } from '../src/core/enforcement/MockEnforcementEngine';
import { canTransition } from '../src/core/sessions/stateMachine';
import { blockDraft, makeApp, T0 } from './helpers';

describe('Focus session engine', () => {
  test('starting a session applies the mode and records source and timestamps', async () => {
    const { app, engine, clock } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    const s = await app.activation.activate(mode.id, 'REMOTE');
    expect(s.sessionStatus).toBe('ACTIVE');
    expect(s.activationSource).toBe('REMOTE');
    expect(s.startedAt).toBe(T0);
    expect(s.plannedEndAt).toBeNull();
    expect(engine.current?.sessionId).toBe(s.id);
    expect(engine.current?.domains).toEqual(['instagram.com', 'youtube.com']);
    expect(app.modes.get(mode.id).mode).toMatchObject({ isActive: true, lastUsedAt: T0 });
    clock.advanceMinutes(25);
    expect(app.sessions.elapsedSeconds()).toBe(25 * 60);
  });

  test('ending a session goes through unlock request and confirmation', async () => {
    const { app, engine, clock } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    clock.advanceMinutes(30);
    const req = await app.sessions.requestUnlock('APP');
    expect(req.sessionStatus).toBe('UNLOCK_REQUESTED');
    await app.sessions.cancelUnlock();
    expect(app.sessions.status()).toBe('ACTIVE');
    await app.sessions.requestUnlock('APP');
    const ended = await app.sessions.confirmUnlock('APP');
    expect(ended).toMatchObject({ sessionStatus: 'COMPLETED', endingReason: 'USER_ENDED', durationSeconds: 1800 });
    expect(app.sessions.current()).toBeNull();
    expect(engine.current).toBeNull();
    expect(app.modes.get(mode.id).mode.isActive).toBe(false);
  });

  test('prevents a second activation and makes repeated activation idempotent', async () => {
    const { app } = await makeApp();
    const a = await app.modes.create(blockDraft({ name: 'A' }));
    const b = await app.modes.create(blockDraft({ name: 'B' }));
    const s1 = await app.activation.activate(a.id, 'REMOTE');
    const again = await app.activation.activate(a.id, 'REMOTE');
    expect(again.id).toBe(s1.id);
    await expect(app.activation.activate(b.id, 'REMOTE')).rejects.toMatchObject({ code: 'SESSION_ALREADY_ACTIVE' });
    expect(app.sessions.history()).toHaveLength(1);
  });

  test('concurrent activations produce exactly one session', async () => {
    const { app } = await makeApp();
    const a = await app.modes.create(blockDraft());
    const results = await Promise.allSettled([
      app.activation.activate(a.id, 'REMOTE'),
      app.activation.activate(a.id, 'REMOTE'),
      app.activation.activate(a.id, 'SIMULATION'),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(3);
    expect(app.sessions.history()).toHaveLength(1);
  });

  test('a failed activation is recorded as FAILED and does not block the next start', async () => {
    const { app, engine } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    engine.failNextApply = 'Usage access permission is missing';
    await expect(app.activation.activate(mode.id, 'REMOTE')).rejects.toMatchObject({ code: 'ACTIVATION_FAILED' });
    const [failed] = app.sessions.history();
    expect(failed).toMatchObject({ sessionStatus: 'FAILED', endingReason: 'ACTIVATION_FAILED', durationSeconds: 0 });
    expect(app.sessions.current()).toBeNull();
    const ok = await app.activation.activate(mode.id, 'REMOTE');
    expect(ok.sessionStatus).toBe('ACTIVE');
  });

  test('NFC activation is refused until hardware exists; simulation is labelled', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await expect(app.activation.activate(mode.id, 'NFC')).rejects.toMatchObject({ code: 'SOURCE_NOT_AVAILABLE' });
    const sim = await app.activation.simulateHardwareTap(mode.id);
    expect(sim.action).toBe('started');
    expect(sim.session.activationSource).toBe('SIMULATION');
    const end = await app.activation.simulateHardwareTap(mode.id);
    expect(end).toMatchObject({ action: 'ended', session: { endingReason: 'SIMULATED_HARDWARE' } });
  });

  test('simulator can be switched off by configuration', async () => {
    const { app } = await makeApp({ config: { devSimulatorEnabled: false } });
    const mode = await app.modes.create(blockDraft());
    await expect(app.activation.activate(mode.id, 'SIMULATION')).rejects.toMatchObject({ code: 'SOURCE_NOT_AVAILABLE' });
  });

  test('state machine rejects illegal transitions', () => {
    expect(canTransition('INACTIVE', 'ACTIVE')).toBe(false);
    expect(canTransition('COMPLETED', 'ACTIVE')).toBe(false);
    expect(canTransition('UNLOCK_REQUESTED', 'ACTIVE')).toBe(true);
    expect(canTransition('ACTIVATING', 'FAILED')).toBe(true);
  });
});

describe('Session recovery', () => {
  test('the session and its timer survive an app restart', async () => {
    const first = await makeApp();
    const mode = await first.app.modes.create(blockDraft());
    const s = await first.app.activation.activate(mode.id, 'REMOTE');

    // Process dies: the mock engine loses its state, the clock moves on.
    first.engine.simulateProcessDeath();
    first.clock.advanceMinutes(90);
    const second = await makeApp({ store: first.store, engine: first.engine, clock: first.clock });
    const current = second.app.sessions.current();
    expect(current?.id).toBe(s.id);
    expect(current?.sessionStatus).toBe('ACTIVE');
    expect(second.app.sessions.elapsedSeconds()).toBe(90 * 60);
    // Restrictions were re-applied.
    expect(first.engine.current?.sessionId).toBe(s.id);
    expect(first.engine.log.some((l) => l.op === 'recover')).toBe(true);
  });

  test('a crash during activation is resolved as FAILED on next launch', async () => {
    const first = await makeApp();
    const mode = await first.app.modes.create(blockDraft());
    // Simulate a crash between phase 1 and phase 2: write ACTIVATING directly.
    await first.app.db.transaction((doc) => {
      doc.sessions.push({
        id: 'crashed',
        userId: doc.userId,
        modeId: mode.id,
        modeSnapshot: { name: mode.name, modeType: 'BLOCK', icon: mode.icon, colour: mode.colour, appCount: 2, websiteCount: 2 },
        startedAt: T0,
        endedAt: null,
        sessionStatus: 'ACTIVATING',
        activationSource: 'REMOTE',
        endingReason: null,
        durationSeconds: null,
        scheduleId: null,
        occurrenceKey: null,
        plannedEndAt: null,
        strict: false,
        failureReason: null,
        enforcementHealthy: true,
        updatedAt: T0,
      });
      doc.activeSessionId = 'crashed';
    });
    const second = await makeApp({ store: first.store, clock: first.clock, engine: new MockEnforcementEngine() });
    expect(second.app.sessions.current()).toBeNull();
    expect(second.app.sessions.history()[0]).toMatchObject({ id: 'crashed', sessionStatus: 'FAILED' });
  });

  test('an unconfirmed unlock request reverts to ACTIVE after restart', async () => {
    const first = await makeApp();
    const mode = await first.app.modes.create(blockDraft());
    await first.app.activation.activate(mode.id, 'REMOTE');
    await first.app.sessions.requestUnlock('APP');
    const second = await makeApp({ store: first.store, engine: first.engine, clock: first.clock });
    expect(second.app.sessions.status()).toBe('ACTIVE');
  });

  test('if restrictions cannot be restored the session keeps running but is flagged', async () => {
    const first = await makeApp();
    const mode = await first.app.modes.create(blockDraft());
    await first.app.activation.activate(mode.id, 'REMOTE');
    first.engine.simulateProcessDeath();
    first.engine.failRecovery = true;
    const second = await makeApp({ store: first.store, engine: first.engine, clock: first.clock });
    const s = second.app.sessions.current();
    expect(s?.sessionStatus).toBe('ACTIVE');
    expect(s?.enforcementHealthy).toBe(false);
  });

  test('a storage failure leaves state unchanged', async () => {
    const { app, store } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    store.failWrites = true;
    await expect(app.activation.activate(mode.id, 'REMOTE')).rejects.toMatchObject({ code: 'PERSISTENCE_FAILED' });
    expect(app.sessions.current()).toBeNull();
    expect(app.sessions.history()).toHaveLength(0);
  });
});
