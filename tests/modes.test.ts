import { isOffgridError } from '../src/core/errors';
import { validateModeDraft } from '../src/core/modes/validation';
import { DEFAULT_CONFIG } from '../src/core/config';
import { allowDraft, blockDraft, makeApp, manyApps, manySites } from './helpers';

describe('Mode management', () => {
  test('creates a Block mode with normalised websites and app targets', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    const { targets } = app.modes.get(mode.id);
    expect(mode.modeType).toBe('BLOCK');
    expect(mode.version).toBe(1);
    expect(targets.filter((t) => t.targetType === 'APP').map((t) => t.packageName)).toEqual([
      'com.instagram.android',
      'com.google.android.youtube',
    ]);
    expect(targets.filter((t) => t.targetType === 'WEBSITE').map((t) => t.domain)).toEqual([
      'instagram.com',
      'youtube.com',
    ]);
    const [summary] = app.modes.list();
    expect(summary).toMatchObject({ appCount: 2, websiteCount: 2, targetCount: 4, isEnforcing: false });
  });

  test('creates an Allow mode; allow-all-websites ignores the website list', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(
      allowDraft({ allowAllWebsites: true, websites: ['reddit.com'] }),
    );
    const { targets } = app.modes.get(mode.id);
    expect(mode.modeType).toBe('ALLOW');
    expect(mode.allowAllWebsites).toBe(true);
    expect(targets.filter((t) => t.targetType === 'WEBSITE')).toHaveLength(0);
  });

  test('Allow mode warns when websites are allowed but no browser is', () => {
    const v = validateModeDraft(allowDraft({ websites: ['wikipedia.org'] }), DEFAULT_CONFIG);
    expect(v.ok).toBe(true);
    expect(v.issues.some((i) => i.severity === 'warning' && /browser/i.test(i.message))).toBe(true);
  });

  test('Block mode with no targets is rejected', () => {
    const v = validateModeDraft(blockDraft({ apps: [], websites: [] }), DEFAULT_CONFIG);
    expect(v.ok).toBe(false);
  });

  test('essential system apps are never stored as targets', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(
      blockDraft({
        apps: [
          { packageName: 'com.android.settings', applicationName: 'Settings' },
          { packageName: 'com.google.android.dialer', applicationName: 'Phone' },
          { packageName: 'com.instagram.android', applicationName: 'Instagram' },
        ],
        websites: [],
      }),
    );
    expect(app.modes.get(mode.id).targets.map((t) => t.packageName)).toEqual(['com.instagram.android']);
  });

  test('edits a mode and keeps the previous configuration as a version', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    const updated = await app.modes.update(mode.id, blockDraft({ name: 'Focus Block', websites: ['reddit.com'] }), 1);
    expect(updated.name).toBe('Focus Block');
    expect(updated.version).toBe(2);
    expect(app.modes.get(mode.id).targets.filter((t) => t.targetType === 'WEBSITE').map((t) => t.domain)).toEqual([
      'reddit.com',
    ]);
    const [v1] = app.modes.versions(mode.id);
    expect(v1.version).toBe(1);
    expect(v1.snapshot.mode.name).toBe('Deep Work');
    expect(v1.snapshot.targets.filter((t) => t.targetType === 'WEBSITE')).toHaveLength(2);

    const restored = await app.modes.restoreVersion(mode.id, 1);
    expect(restored.name).toBe('Deep Work');
    expect(restored.version).toBe(3);
  });

  test('rejects a stale edit (optimistic concurrency)', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.modes.rename(mode.id, 'Renamed');
    await expect(app.modes.update(mode.id, blockDraft(), 1)).rejects.toThrow(/changed since/);
  });

  test('rename, icon, colour and type changes', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.modes.rename(mode.id, 'Evenings');
    await app.modes.patch(mode.id, { icon: 'moon', colour: '#6c5ce7' });
    const changed = await app.modes.patch(mode.id, { modeType: 'ALLOW' });
    expect(changed).toMatchObject({ name: 'Evenings', icon: 'moon', colour: '#6C5CE7', modeType: 'ALLOW' });
  });

  test('adds and removes targets', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.modes.addTargets(mode.id, { websites: ['reddit.com', 'Reddit.com'], apps: [{ packageName: 'com.reddit.frontpage', applicationName: 'Reddit' }] });
    let t = app.modes.get(mode.id).targets;
    expect(t.filter((x) => x.domain === 'reddit.com')).toHaveLength(1);
    expect(t).toHaveLength(6);
    await app.modes.removeTargets(mode.id, { websites: ['instagram.com'], appKeys: ['com.instagram.android'] });
    t = app.modes.get(mode.id).targets;
    expect(t).toHaveLength(4);
  });

  test('deletes a mode with its targets and schedules', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Mornings', startTime: '09:00', endTime: '11:00', weekdays: [1, 2, 3], isEnabled: true });
    await app.modes.delete(mode.id);
    expect(app.modes.list()).toHaveLength(0);
    expect(app.db.snapshot.targets).toHaveLength(0);
    expect(app.schedules.list()).toHaveLength(0);
  });

  test('duplicates a mode with all targets and a unique name', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    const copy = await app.modes.duplicate(mode.id);
    expect(copy.id).not.toBe(mode.id);
    expect(copy.name).toBe('Deep Work copy');
    expect(app.modes.get(copy.id).targets).toHaveLength(4);
    const copy2 = await app.modes.duplicate(mode.id);
    expect(copy2.name).toBe('Deep Work copy 2');
  });

  test('search and sort', async () => {
    const { app, clock } = await makeApp();
    await app.modes.create(blockDraft({ name: 'Bravo' }));
    clock.advanceMinutes(1);
    await app.modes.create(blockDraft({ name: 'Alpha', websites: manySites(5) }));
    expect(app.modes.list({ sort: 'name' }).map((s) => s.mode.name)).toEqual(['Alpha', 'Bravo']);
    expect(app.modes.list({ sort: 'created' }).map((s) => s.mode.name)).toEqual(['Alpha', 'Bravo']);
    expect(app.modes.list({ sort: 'targets' })[0].mode.name).toBe('Alpha');
    expect(app.modes.list({ search: 'brav' }).map((s) => s.mode.name)).toEqual(['Bravo']);
  });

  test('templates create user modes and pre-select only installed apps', async () => {
    const { app } = await makeApp();
    const installed = await app.catalog.listInstalledApps();
    const draft = app.modes.draftFromTemplate('study', installed);
    expect(draft.apps.length).toBeGreaterThan(0);
    const mode = await app.modes.create(draft);
    expect(mode.templateKey).toBe('study');
    expect(mode.isTemplate).toBe(false);
  });
});

describe('Limits', () => {
  test('a user can have at most 10 modes', async () => {
    const { app } = await makeApp();
    for (let i = 0; i < 10; i++) await app.modes.create(blockDraft({ name: `Mode ${i}` }));
    expect(app.modes.canCreateMore()).toBe(false);
    await expect(app.modes.create(blockDraft({ name: 'Eleven' }))).rejects.toMatchObject({ code: 'MODE_LIMIT_REACHED' });
    const first = app.modes.list()[0].mode.id;
    await expect(app.modes.duplicate(first)).rejects.toMatchObject({ code: 'MODE_LIMIT_REACHED' });
  });

  test('the mode limit is configurable', async () => {
    const { app } = await makeApp({ config: { maxModesPerUser: 2 } });
    await app.modes.create(blockDraft({ name: 'One' }));
    await app.modes.create(blockDraft({ name: 'Two' }));
    await expect(app.modes.create(blockDraft({ name: 'Three' }))).rejects.toMatchObject({ code: 'MODE_LIMIT_REACHED' });
  });

  test('a mode can hold at most 50 apps and websites combined', async () => {
    const { app } = await makeApp();
    const ok = await app.modes.create(blockDraft({ apps: manyApps(30), websites: manySites(20) }));
    expect(app.modes.get(ok.id).targets).toHaveLength(50);
    const err = await app.modes
      .create(blockDraft({ name: 'Too many', apps: manyApps(30), websites: manySites(21) }))
      .catch((e) => e);
    expect(isOffgridError(err, 'VALIDATION_FAILED')).toBe(true);
    expect(err.message).toMatch(/up to 50/);
    await expect(app.modes.addTargets(ok.id, { websites: ['one-more.com'] })).rejects.toThrow(/up to 50/);
  });

  test('target count: duplicates collapse and allow-all-websites does not count sites', () => {
    const v = validateModeDraft(
      blockDraft({ apps: [...manyApps(2), ...manyApps(2)], websites: ['a.com', 'A.com', 'www.a.com'] }),
      DEFAULT_CONFIG,
    );
    expect(v.targetCount).toBe(3);
    const allow = validateModeDraft(allowDraft({ allowAllWebsites: true, websites: manySites(60) }), DEFAULT_CONFIG);
    expect(allow.ok).toBe(true);
    expect(allow.targetCount).toBe(1);
  });
});

describe('Active mode protection', () => {
  test('a running mode cannot be edited or deleted until the session ends', async () => {
    const { app } = await makeApp();
    const mode = await app.modes.create(blockDraft());
    await app.activation.activate(mode.id, 'REMOTE');
    await expect(app.modes.rename(mode.id, 'Changed')).rejects.toMatchObject({ code: 'MODE_LOCKED' });
    await expect(app.modes.delete(mode.id)).rejects.toMatchObject({ code: 'MODE_LOCKED' });
    expect(app.modes.list()[0].isEnforcing).toBe(true);
    await app.activation.deactivate('APP');
    await app.modes.rename(mode.id, 'Changed');
    expect(app.modes.get(mode.id).mode.name).toBe('Changed');
  });
});
