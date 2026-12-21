import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { describeError, isOffgridError } from '../../core/errors';
import { COMMON_TIMEZONES, formatHHmm, parseHHmm, WEEKDAY_SHORT } from '../../core/schedules/time';
import type { ScheduleDraft } from '../../core/types';
import { Banner, Body, Button, Card, Chip, LinkButton, Row, Screen, SectionHeader, TextField, ToggleRow, useConfirm } from '../../ui/components';
import { weekdaySummary } from '../../ui/panels/SchedulesPanel';
import { useOffgrid } from '../../ui/OffgridProvider';
import { font, spacing, type, usePalette } from '../../ui/theme';

const PRESETS: { label: string; days: number[] }[] = [
  { label: 'Every day', days: [0, 1, 2, 3, 4, 5, 6] },
  { label: 'Weekdays', days: [1, 2, 3, 4, 5] },
  { label: 'Weekends', days: [0, 6] },
];

export default function ScheduleEditor() {
  const app = useOffgrid();
  const p = usePalette();
  const params = useLocalSearchParams<{ id?: string; modeId?: string }>();
  const existing = params.id ? app.db.snapshot.schedules.find((s) => s.id === params.id) : undefined;
  const modes = app.modes.list({ sort: 'name' });
  const [draft, setDraft] = useState<ScheduleDraft>(
    existing ?? {
      modeId: params.modeId ?? modes[0]?.mode.id ?? '',
      scheduleName: `${(modes.find((m) => m.mode.id === params.modeId) ?? modes[0])?.mode.name ?? 'Focus'} schedule`.slice(0, 40),
      startTime: '09:00',
      endTime: '11:00',
      weekdays: [1, 2, 3, 4, 5],
      isEnabled: true,
      timezone: app.db.snapshot.settings.timezone,
    },
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmNode, confirm] = useConfirm();

  const v = useMemo(() => app.schedules.validate(draft, params.id), [app, draft, params.id]);
  const set = (patch: Partial<ScheduleDraft>) => setDraft({ ...draft, ...patch });
  const crossesMidnight = !!draft.endTime && parseHHmm(draft.endTime) && parseHHmm(draft.startTime) && draft.endTime < draft.startTime;
  const running = app.sessions.current();
  const runningThis = !!params.id && running?.scheduleId === params.id;

  const save = async (allowOverlap = false) => {
    setError(null);
    setSaving(true);
    try {
      if (params.id) await app.schedules.update(params.id, draft, { allowOverlap });
      else await app.schedules.create(draft, { allowOverlap });
      router.back();
    } catch (e) {
      if (isOffgridError(e, 'SCHEDULE_CONFLICT')) {
        const ok = await confirm({ title: 'This schedule overlaps another', body: e.message, confirmLabel: 'Save anyway' });
        if (ok) await save(true);
      } else setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!params.id) return;
    const ok = await confirm({
      title: 'Delete this schedule?',
      body: runningThis ? 'The session it started keeps running until its end time.' : 'Future activations are cancelled.',
      confirmLabel: 'Delete schedule',
      destructive: true,
    });
    if (!ok) return;
    await app.schedules.delete(params.id).catch((e) => setError(describeError(e)));
    router.back();
  };

  return (
    <Screen
      edges={['bottom']}
      footer={<Button label={params.id ? 'Save schedule' : 'Create schedule'} onPress={() => save()} loading={saving} disabled={!v.ok} />}
    >
      {confirmNode}
      <Stack.Screen options={{ title: params.id ? 'Edit schedule' : 'New schedule' }} />
      {error ? <Banner tone="danger" text={error} /> : null}
      {runningThis ? <Banner tone="info" text="This schedule's session is running. Changes apply from the next occurrence." /> : null}

      <TextField label="Schedule name" value={draft.scheduleName} onChangeText={(scheduleName) => set({ scheduleName })} placeholder="e.g. Weekday mornings" maxLength={40} />

      <Text style={[type.label, { fontSize: 15, color: p.text, marginBottom: spacing.sm }]}>Mode</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.xl }}>
        {modes.map(({ mode }) => (
          <Chip key={mode.id} label={mode.name} selected={draft.modeId === mode.id} colour={mode.colour} onPress={() => set({ modeId: mode.id })} />
        ))}
      </View>

      <Row style={{ alignItems: 'flex-start' }} gap={spacing.md}>
        <View style={{ flex: 1 }}>
          <TimeField label="Starts" value={draft.startTime} onChange={(startTime) => set({ startTime: startTime ?? draft.startTime })} />
        </View>
        <View style={{ flex: 1 }}>
          <TimeField label="Ends" value={draft.endTime} optional onChange={(endTime) => set({ endTime })} />
        </View>
      </Row>
      {crossesMidnight ? <Body muted small>Ends the next day at {formatHHmm(draft.endTime as string)}.</Body> : null}
      {!draft.endTime ? <Body muted small>No end time: the mode runs until you end it.</Body> : null}

      <SectionHeader title="Repeat" action={<Text style={[type.small, { color: p.textSecondary }]}>{weekdaySummary(draft.weekdays)}</Text>} />
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: spacing.md }}>
        {WEEKDAY_SHORT.map((d, i) => {
          const on = draft.weekdays.includes(i);
          return (
            <Pressable
              key={d}
              accessibilityRole="checkbox"
              accessibilityLabel={d}
              accessibilityState={{ checked: on }}
              onPress={() => set({ weekdays: on ? draft.weekdays.filter((x) => x !== i) : [...draft.weekdays, i].sort() })}
              style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? p.accent : p.surface, transform: [{ scale: pressed ? 0.94 : 1 }] })}
            >
              <Text style={[type.small, { fontSize: 15, fontFamily: font.extrabold, color: on ? p.accentText : p.text }]}>{d.slice(0, 1)}</Text>
            </Pressable>
          );
        })}
      </View>
      <Row style={{ flexWrap: 'wrap' }} gap={spacing.sm}>
        {PRESETS.map((pr) => (
          <Chip key={pr.label} label={pr.label} onPress={() => set({ weekdays: pr.days })} />
        ))}
      </Row>

      <SectionHeader title="Timezone" />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {COMMON_TIMEZONES.map((tz) => (
          <Chip key={tz} label={tz} selected={draft.timezone === tz} onPress={() => set({ timezone: tz })} />
        ))}
      </View>

      <Card style={{ marginTop: spacing.lg }}>
        <ToggleRow label="Enabled" value={draft.isEnabled} onValueChange={(isEnabled) => set({ isEnabled })} />
      </Card>

      {v.errors.map((e) => (
        <Body key={e} small style={{ color: p.danger, marginTop: spacing.md }}>
          {e}
        </Body>
      ))}
      {v.conflicts.length > 0 ? (
        <Banner
          tone="warning"
          text={`Overlaps with ${v.conflicts.map((c) => `${c.scheduleName} (${c.weekdays.map((d) => WEEKDAY_SHORT[d]).join(', ')})`).join('; ')}. When schedules overlap, the one that starts first runs and the other is skipped.`}
        />
      ) : null}

      <Text style={[type.small, { color: p.textSecondary, textAlign: 'center', marginTop: spacing.xl, paddingHorizontal: spacing.sm }]}>
        Ending a scheduled session early finishes that day's occurrence. A session you start manually afterwards does not inherit this schedule's end time.
      </Text>

      {params.id ? <LinkButton label="Delete schedule" icon="trash-outline" onPress={remove} style={{ marginTop: spacing.lg }} /> : null}
    </Screen>
  );
}

/** HH:mm entry with quick adjust buttons; validates as you type. */
function TimeField({ label, value, onChange, optional }: { label: string; value: string | null; onChange: (v: string | null) => void; optional?: boolean }) {
  const [text, setText] = useState(value ?? '');
  const bump = (mins: number) => {
    const t = parseHHmm(value ?? '09:00') ?? { hour: 9, minute: 0 };
    const total = (((t.hour * 60 + t.minute + mins) % 1440) + 1440) % 1440;
    const next = `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
    setText(next);
    onChange(next);
  };
  const invalid = !!text && !parseHHmm(text);
  return (
    <View>
      <TextField
        label={label}
        value={text}
        placeholder={optional ? 'None' : 'HH:mm'}
        keyboardType="numbers-and-punctuation"
        maxLength={5}
        onChangeText={(t) => {
          setText(t);
          if (!t && optional) onChange(null);
          else if (parseHHmm(t)) onChange(t);
        }}
        error={invalid ? 'Use 24-hour HH:mm, e.g. 21:30' : null}
        hint={value ? formatHHmm(value) : optional ? 'Optional' : undefined}
      />
      <Row gap={spacing.sm} style={{ marginTop: -spacing.xs, marginBottom: spacing.lg, flexWrap: 'wrap' }}>
        <Chip label="−30m" onPress={() => bump(-30)} />
        <Chip label="+30m" onPress={() => bump(30)} />
        {optional && value ? (
          <Chip
            label="Clear"
            onPress={() => {
              setText('');
              onChange(null);
            }}
          />
        ) : null}
      </Row>
    </View>
  );
}
