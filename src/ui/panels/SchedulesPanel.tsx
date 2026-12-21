import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { describeError, isOffgridError } from '../../core/errors';
import { formatHHmm, WEEKDAY_SHORT } from '../../core/schedules/time';
import type { Schedule } from '../../core/types';
import { Badge, Banner, Button, Card, EmptyState, FadeIn, ModeIcon, PressableScale, Row, Toggle, useConfirm } from '../components';
import { dateTime } from '../format';
import { useOffgrid, useOffgridState } from '../OffgridProvider';
import { font, spacing, type, usePalette } from '../theme';

export function weekdaySummary(days: number[]): string {
  const set = [...new Set(days)].sort();
  if (set.length === 7) return 'Everyday';
  if (set.length === 5 && [1, 2, 3, 4, 5].every((d) => set.includes(d))) return 'Weekdays';
  if (set.length === 2 && set.includes(0) && set.includes(6)) return 'Weekends';
  return set.map((d) => WEEKDAY_SHORT[d]).join(', ');
}

export function SchedulesPanel() {
  const app = useOffgrid();
  useOffgridState(); // re-render on change
  const p = usePalette();
  const [error, setError] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();
  const schedules = app.schedules.list();
  const next = app.schedules.next();
  const hasModes = app.db.snapshot.modes.length > 0;
  const tz = app.db.snapshot.settings.timezone;

  const toggle = async (s: Schedule, value: boolean) => {
    setError(null);
    try {
      await app.schedules.setEnabled(s.id, value);
    } catch (e) {
      if (isOffgridError(e, 'SCHEDULE_CONFLICT')) {
        const ok = await confirm({ title: 'Schedules overlap', body: e.message, confirmLabel: 'Turn on anyway' });
        if (ok) await app.schedules.setEnabled(s.id, value, { allowOverlap: true }).catch((x) => setError(describeError(x)));
      } else setError(describeError(e));
    }
  };

  const nextMode = next ? app.db.snapshot.modes.find((m) => m.id === next.modeId) : null;
  const nextSchedule = next ? schedules.find((s) => s.id === next.scheduleId) : null;

  if (!hasModes) {
    return (
      <EmptyState
        icon="calendar-outline"
        title="Create a mode first"
        body="Schedules start one of your modes automatically."
        action={<Button label="Create mode" onPress={() => router.push('/mode/editor')} />}
      />
    );
  }

  return (
    <View>
      {confirmNode}
      {error ? <Banner tone="danger" text={error} /> : null}

      {next && nextMode ? (
        <FadeIn>
          <Card style={{ marginBottom: spacing.lg }}>
            <Text style={[type.caption, { color: p.textSecondary, textTransform: 'uppercase' }]}>Next activation</Text>
            <Row gap={spacing.lg} style={{ marginTop: spacing.md }}>
              <ModeIcon icon={nextMode.icon} colour={nextMode.colour} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={[type.h3, { color: p.text }]}>{nextMode.name}</Text>
                <Text style={[type.small, { color: p.textSecondary, marginTop: 2 }]}>
                  {dateTime(next.startAt.toISOString())}
                  {next.endAt ? ` until ${dateTime(next.endAt.toISOString())}` : ', until you end it'} · {nextSchedule?.scheduleName}
                </Text>
              </View>
            </Row>
          </Card>
        </FadeIn>
      ) : null}

      {schedules.length === 0 ? (
        <EmptyState icon="calendar-outline" title="No schedules yet" body="Start a mode automatically, like Study Mode every weekday at 9 AM." />
      ) : (
        <View style={{ gap: spacing.md }}>
          {schedules.map((s, i) => {
            const mode = app.db.snapshot.modes.find((m) => m.id === s.modeId);
            const upcoming = app.schedules.nextForSchedule(s.id);
            return (
              <FadeIn key={s.id} delay={i * 40}>
                <Card onPress={() => router.push({ pathname: '/schedule/editor', params: { id: s.id } })} accessibilityLabel={`Schedule ${s.scheduleName}`} style={{ paddingVertical: spacing.xl }}>
                  <Row gap={spacing.lg}>
                    <View style={{ flex: 1, gap: 4, opacity: s.isEnabled ? 1 : 0.55 }}>
                      <Text style={[type.h3, { fontFamily: font.extrabold, color: p.text }]}>{s.scheduleName}</Text>
                      <Text style={[type.small, { color: p.textSecondary }]}>
                        {formatHHmm(s.startTime)}
                        {s.endTime ? ` – ${formatHHmm(s.endTime)}` : ' · no end time'} · {weekdaySummary(s.weekdays)}
                      </Text>
                      <Text style={[type.small, { color: p.textSecondary }]}>Mode: {mode?.name ?? 'Deleted mode'}</Text>
                      {s.isEnabled && upcoming ? <Text style={[type.small, { color: p.textSecondary }]}>Next: {dateTime(upcoming.startAt.toISOString())}</Text> : null}
                      {s.timezone !== tz ? <Badge label={s.timezone} tone="warning" /> : null}
                    </View>
                    <Toggle label={`${s.scheduleName} enabled`} value={s.isEnabled} onValueChange={(v) => toggle(s, v)} />
                  </Row>
                </Card>
              </FadeIn>
            );
          })}
        </View>
      )}

      <View style={{ alignItems: 'center', marginTop: spacing.xxl, gap: spacing.md }}>
        <Text style={[type.body, { fontFamily: font.extrabold, color: p.textSecondary }]}>Create new schedule</Text>
        <PressableScale
          accessibilityRole="button"
          accessibilityLabel="Create new schedule"
          onPress={() => router.push('/schedule/editor')}
          style={{ width: 68, height: 68, borderRadius: 34, borderWidth: 1.5, borderColor: p.border, alignItems: 'center', justifyContent: 'center', backgroundColor: p.bg }}
        >
          <Ionicons name="add" size={30} color={p.text} />
        </PressableScale>
      </View>

      <Text style={[type.small, { color: p.textSecondary, textAlign: 'center', marginTop: spacing.xxl, paddingHorizontal: spacing.sm }]}>
        Times use {tz}. If you end a scheduled session early, that day's session is over: it won't restart, and a session you start afterwards runs until you end it.
      </Text>
    </View>
  );
}
