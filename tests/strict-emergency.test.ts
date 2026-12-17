import { blockDraft, makeApp } from './helpers';

describe('Strict Mode', () => {
  test('cannot be enabled without accepting the warning', async () => {
    const { app } = await makeApp();
    await expect(app.strict.setEnabled(true)).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await app.strict.setEnabled(true, { acknowledgedWarning: true });
    expect(app.strict.settings().enabled).toBe(true);
  });

  test('blocks ordinary in-app early termination but honours schedule end, hardware and emergency', async () => {
    const { app } = await makeApp();
    await app.strict.setEnabled(true, { acknowledgedWarning: true });
    const mode = await app.modes.create(blockDraft());
    const s = await app.activation.activate(mode.id, 'REMOTE');
    expect(s.strict).toBe(true);
    expect(app.sessions.canEndFromApp().allowed).toBe(false);
    await expect(app.activation.deactivate('APP')).rejects.toMatchObject({ code: 'STRICT_MODE_ACTIVE' });
    await expect(app.sessions.requestUnlock('APP')).rejects.toMatchObject({ code: 'STRICT_MODE_ACTIVE' });
    expect(app.sessions.status()).toBe('ACTIVE');
    // The (simulated) hardware toggle still works.
    const ended = await app.activation.deactivate('SIMULATED_HARDWARE');
    expect(ended.endingReason).toBe('SIMULATED_HARDWARE');
  });

  test('cannot be switched off during a session, but can be switched on and strengthens it', async () => {
    const { app, engine } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    const s = await app.activation.activate(mode.id, 'REMOTE');
    expect(s.strict).toBe(false);
    await app.strict.setEnabled(true, { acknowledgedWarning: true });
    expect(app.sessions.current()?.strict).toBe(true);
    expect(engine.current?.strict).toBe(true);
    await expect(app.strict.setEnabled(false)).rejects.toMatchObject({ code: 'STRICT_MODE_LOCKED' });
    await app.sessions.emergencyUnlock();
    await app.strict.setEnabled(false);
    expect(app.strict.settings().enabled).toBe(false);
  });

  test('permission-health check reports readiness and limitations', async () => {
    const { app, engine } = await makeApp();
    let r = await app.strict.readiness();
    expect(r.ready).toBe(true);
    expect(r.capabilities.isSimulated).toBe(true);
    expect(r.limitations.join(' ')).toMatch(/no apps or websites are actually blocked/);
    engine.permissions.SIMULATED_BLOCKING = 'DENIED';
    r = await app.strict.readiness();
    expect(r.ready).toBe(false);
    expect(r.missing.map((m) => m.permissionName)).toEqual(['SIMULATED_BLOCKING']);
  });
});

describe('Emergency unlock', () => {
  test('starts with five credits and deducts exactly one per use', async () => {
    const { app } = await makeApp();
    expect(app.emergency.remaining()).toBe(5);
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    const { session, event } = await app.sessions.emergencyUnlock();
    expect(session).toMatchObject({ sessionStatus: 'EMERGENCY_UNLOCKED', endingReason: 'EMERGENCY_UNLOCK' });
    expect(event).toMatchObject({ creditsBefore: 5, creditsAfter: 4, sessionId: session.id });
    expect(app.emergency.remaining()).toBe(4);
    expect(app.emergency.history()).toHaveLength(1);
    expect(app.sessions.current()).toBeNull();
  });

  test('works in Strict Mode', async () => {
    const { app } = await makeApp();
    await app.strict.setEnabled(true, { acknowledgedWarning: true });
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    await app.sessions.emergencyUnlock();
    expect(app.emergency.remaining()).toBe(4);
  });

  test('refuses when no credits remain', async () => {
    const { app } = await makeApp({ config: { initialEmergencyCredits: 1 } });
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    await app.sessions.emergencyUnlock();
    await app.activation.activate(mode.id, 'REMOTE');
    await expect(app.sessions.emergencyUnlock()).rejects.toMatchObject({ code: 'NO_EMERGENCY_CREDITS' });
    expect(app.emergency.remaining()).toBe(0);
    expect(app.sessions.status()).toBe('ACTIVE');
  });

  test('restarts never re-grant or double-spend credits', async () => {
    const first = await makeApp();
    const mode = await first.app.modes.create(blockDraft());
    await first.app.activation.activate(mode.id, 'REMOTE');
    await first.app.sessions.emergencyUnlock();
    for (let i = 0; i < 3; i++) {
      const again = await makeApp({ store: first.store, engine: first.engine, clock: first.clock });
      expect(again.app.emergency.remaining()).toBe(4);
      expect(again.app.emergency.history()).toHaveLength(1);
    }
  });

  test('concurrent emergency requests spend one credit', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    await Promise.allSettled([app.sessions.emergencyUnlock(), app.sessions.emergencyUnlock()]);
    expect(app.emergency.remaining()).toBe(4);
    expect(app.emergency.history()).toHaveLength(1);
  });

  test('credit entitlement is configurable', async () => {
    const { app } = await makeApp({ config: { initialEmergencyCredits: 3 } });
    expect(app.emergency.state()).toMatchObject({ initialCredits: 3, remainingCredits: 3 });
  });
});
