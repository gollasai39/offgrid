import { findConflicts, occurrenceOn } from '../src/core/schedules/occurrences';
import { tzOffsetMinutes, zonedParts, zonedToUtc } from '../src/core/schedules/time';
import type { Schedule } from '../src/core/types';
import { blockDraft, makeApp } from './helpers';

// T0 is Thursday 2026-12-17 09:00 IST (03:30Z). Weekday 4.
const THU = 4;

async function setup() {
  const h = await makeApp();
  const mode = await h.app.modes.create(blockDraft());
  return { ...h, mode };
}

describe('Timezone handling', () => {
  test('defaults new users to Asia/Kolkata', async () => {
    const { app } = await makeApp();
    expect(app.db.snapshot.settings.timezone).toBe('Asia/Kolkata');
  });

  test('converts local wall time to UTC', () => {
    expect(zonedToUtc(2026, 12, 17, 9, 0, 'Asia/Kolkata').toISOString()).toBe('2026-12-17T03:30:00.000Z');
    expect(tzOffsetMinutes(new Date('2026-12-17T00:00:00Z'), 'Asia/Kolkata')).toBe(330);
    // DST: New York is UTC-4 in July, UTC-5 in December.
    expect(zonedToUtc(2026, 7, 1, 9, 0, 'America/New_York').toISOString()).toBe('2026-07-01T13:00:00.000Z');
    expect(zonedToUtc(2026, 12, 1, 9, 0, 'America/New_York').toISOString()).toBe('2026-12-01T14:00:00.000Z');
    expect(zonedParts(new Date('2026-12-17T03:30:00Z'), 'Asia/Kolkata')).toMatchObject({ hour: 9, minute: 0, weekday: THU });
  });

  test('overnight schedules end the next day', () => {
    const s: Schedule = {
      id: 's', userId: 'u', modeId: 'm', scheduleName: 'Sleep', startTime: '23:00', endTime: '07:00',
      weekdays: [THU], timezone: 'Asia/Kolkata', isEnabled: true, createdAt: '', updatedAt: '',
    };
    const o = occurrenceOn(s, { year: 2026, month: 12, day: 17 });
    expect(o?.startAt.toISOString()).toBe('2026-12-17T17:30:00.000Z');
    expect(o?.endAt?.toISOString()).toBe('2026-12-18T01:30:00.000Z');
  });

  test('timezone can be changed', async () => {
    const { app } = await makeApp();
    await app.setTimezone('Europe/London');
    expect(app.db.snapshot.settings.timezone).toBe('Europe/London');
    await expect(app.setTimezone('Mars/Olympus')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });
});

describe('Schedule management', () => {
  test('creates, edits, disables and deletes schedules', async () => {
    const { app, mode } = await setup();
    const s = await app.schedules.create({ modeId: mode.id, scheduleName: 'Morning study', startTime: '10:00', endTime: '12:00', weekdays: [1, 2, 3, 4, 5], isEnabled: true });
    expect(s.timezone).toBe('Asia/Kolkata');
    expect(app.schedules.next()?.startAt.toISOString()).toBe('2026-12-17T04:30:00.000Z');
    await app.schedules.update(s.id, { ...s, startTime: '10:30' });
    expect(app.schedules.get(s.id).startTime).toBe('10:30');
    await app.schedules.setEnabled(s.id, false);
    expect(app.schedules.next()).toBeNull();
    await app.schedules.delete(s.id);
    expect(app.schedules.list()).toHaveLength(0);
  });

  test('validates input', async () => {
    const { app, mode } = await setup();
    const v = app.schedules.validate({ modeId: 'nope', scheduleName: '', startTime: '25:00', endTime: '25:00', weekdays: [], isEnabled: true });
    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThanOrEqual(4);
    await expect(
      app.schedules.create({ modeId: mode.id, scheduleName: 'Same', startTime: '10:00', endTime: '10:00', weekdays: [1], isEnabled: true }),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  test('detects overlapping schedules and requires explicit confirmation', async () => {
    const { app, mode } = await setup();
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Work', startTime: '09:00', endTime: '17:00', weekdays: [1, 2, 3, 4, 5], isEnabled: true });
    const draft = { modeId: mode.id, scheduleName: 'Lunch detox', startTime: '13:00', endTime: '14:00', weekdays: [3, 6], isEnabled: true };
    const v = app.schedules.validate(draft);
    expect(v.conflicts).toEqual([expect.objectContaining({ scheduleName: 'Work', weekdays: [3] })]);
    await expect(app.schedules.create(draft)).rejects.toMatchObject({ code: 'SCHEDULE_CONFLICT' });
    await app.schedules.create(draft, { allowOverlap: true });
    expect(app.schedules.list()).toHaveLength(2);
  });

  test('overnight overlap across the week boundary is detected', () => {
    const base = { userId: 'u', modeId: 'm', timezone: 'Asia/Kolkata', isEnabled: true, createdAt: '', updatedAt: '' };
    const sat: Schedule = { ...base, id: 'a', scheduleName: 'Sat night', startTime: '22:00', endTime: '06:00', weekdays: [6] };
    const sun: Schedule = { ...base, id: 'b', scheduleName: 'Sun early', startTime: '05:00', endTime: '07:00', weekdays: [0] };
    expect(findConflicts(sun, [sat])).toHaveLength(1);
    const disabled = { ...sat, isEnabled: false };
    expect(findConflicts(sun, [disabled])).toHaveLength(0);
  });

  test('supports multiple schedules and reports the next activation', async () => {
    const { app, mode } = await setup();
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Evening', startTime: '19:00', endTime: '21:00', weekdays: [THU], isEnabled: true });
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Noon', startTime: '12:00', endTime: '13:00', weekdays: [THU], isEnabled: true });
    expect(app.schedules.next()?.startAt.toISOString()).toBe('2026-12-17T06:30:00.000Z');
    expect(app.schedules.upcoming().length).toBeGreaterThanOrEqual(2);
  });
});

describe('Schedule activation', () => {
  test('starts the mode at the start time and ends it at the end time', async () => {
    const { app, mode, clock, engine } = await setup();
    const s = await app.schedules.create({ modeId: mode.id, scheduleName: 'Study', startTime: '10:00', endTime: '11:00', weekdays: [THU], isEnabled: true });
    expect(engine.scheduled.map((e) => e.occurrenceKey)).toContain(`${s.id}@2026-12-17`);

    clock.set('2026-12-17T04:29:00Z'); // 09:59 IST
    expect((await app.tick()).started).toHaveLength(0);

    clock.set('2026-12-17T04:30:00Z'); // 10:00 IST
    const r = await app.tick();
    expect(r.started).toHaveLength(1);
    const session = app.sessions.current();
    expect(session).toMatchObject({ activationSource: 'SCHEDULE', scheduleId: s.id, plannedEndAt: '2026-12-17T05:30:00.000Z' });

    // Evaluating again does not start a second session.
    expect((await app.tick()).started).toHaveLength(0);

    clock.set('2026-12-17T05:31:00Z');
    const end = await app.tick();
    expect(end.ended[0]).toMatchObject({ sessionStatus: 'COMPLETED', endingReason: 'SCHEDULE_ENDED', endedAt: '2026-12-17T05:30:00.000Z', durationSeconds: 3600 });
    expect(app.sessions.current()).toBeNull();
  });

  test('catches up after a device restart in the middle of a scheduled window', async () => {
    const first = await setup();
    await first.app.schedules.create({ modeId: first.mode.id, scheduleName: 'Study', startTime: '10:00', endTime: '12:00', weekdays: [THU], isEnabled: true });
    first.clock.set('2026-12-17T05:00:00Z'); // 10:30 IST, app was not running at 10:00
    const second = await (await import('./helpers')).makeApp({ store: first.store, engine: first.engine, clock: first.clock });
    expect(second.app.sessions.current()).toMatchObject({ activationSource: 'SCHEDULE', plannedEndAt: '2026-12-17T06:30:00.000Z' });
  });

  test('a scheduled window that passed entirely while off is not started late', async () => {
    const first = await setup();
    await first.app.schedules.create({ modeId: first.mode.id, scheduleName: 'Study', startTime: '10:00', endTime: '11:00', weekdays: [THU], isEnabled: true });
    first.clock.set('2026-12-17T06:00:00Z'); // 11:30 IST
    await first.app.tick();
    expect(first.app.sessions.current()).toBeNull();
  });

  test('a disabled schedule never activates', async () => {
    const { app, mode, clock } = await setup();
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Off', startTime: '10:00', endTime: '11:00', weekdays: [THU], isEnabled: false });
    clock.set('2026-12-17T04:45:00Z');
    expect((await app.tick()).started).toHaveLength(0);
  });

  test('a schedule is skipped when another session is already running', async () => {
    const { app, mode, clock } = await setup();
    const other = await app.modes.create(blockDraft({ name: 'Other' }));
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Study', startTime: '10:00', endTime: '11:00', weekdays: [THU], isEnabled: true });
    await app.activation.activate(other.id, 'REMOTE');
    clock.set('2026-12-17T04:30:00Z');
    const r = await app.tick();
    expect(r.skipped[0]).toMatchObject({ outcome: 'SKIPPED_ACTIVE_SESSION' });
    expect(app.sessions.current()?.modeId).toBe(other.id);
  });
});

describe('Schedule cancellation', () => {
  test('a manual unlock ends that occurrence; it does not restart and a new manual session has no inherited end', async () => {
    const { app, mode, clock } = await setup();
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Study', startTime: '10:00', endTime: '12:00', weekdays: [THU], isEnabled: true });
    clock.set('2026-12-17T04:30:00Z');
    await app.tick();
    clock.advanceMinutes(20);
    const ended = await app.activation.deactivate('APP');
    expect(ended.endingReason).toBe('USER_ENDED_EARLY');

    // Still inside the 10:00-12:00 window: the scheduler must not restart it.
    clock.advanceMinutes(5);
    expect((await app.tick()).started).toHaveLength(0);
    expect(app.sessions.current()).toBeNull();

    // A manual session started now has no planned end and does not end at 12:00.
    const manual = await app.activation.activate(mode.id, 'REMOTE');
    expect(manual.plannedEndAt).toBeNull();
    expect(manual.scheduleId).toBeNull();
    clock.set('2026-12-17T06:31:00Z'); // 12:01 IST
    expect((await app.tick()).ended).toHaveLength(0);
    expect(app.sessions.current()?.id).toBe(manual.id);
  });

  test('the next day the schedule runs again', async () => {
    const { app, mode, clock } = await setup();
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Daily', startTime: '10:00', endTime: '11:00', weekdays: [0, 1, 2, 3, 4, 5, 6], isEnabled: true });
    clock.set('2026-12-17T04:30:00Z');
    await app.tick();
    await app.activation.deactivate('APP');
    clock.set('2026-12-18T04:30:00Z');
    expect((await app.tick()).started).toHaveLength(1);
  });

  test('Strict Mode: a scheduled session cannot be ended from the app before its end', async () => {
    const { app, mode, clock } = await setup();
    await app.strict.setEnabled(true, { acknowledgedWarning: true });
    await app.schedules.create({ modeId: mode.id, scheduleName: 'Study', startTime: '10:00', endTime: '11:00', weekdays: [THU], isEnabled: true });
    clock.set('2026-12-17T04:30:00Z');
    await app.tick();
    await expect(app.activation.deactivate('APP')).rejects.toMatchObject({ code: 'STRICT_MODE_ACTIVE' });
    clock.set('2026-12-17T05:30:00Z');
    expect((await app.tick()).ended).toHaveLength(1);
  });
});
