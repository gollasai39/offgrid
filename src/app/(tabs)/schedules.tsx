import { router } from 'expo-router';
import React, { useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { describeError, isOffgridError } from '../../core/errors';
import { formatHHmm, WEEKDAY_SHORT } from '../../core/schedules/time';
import type { Schedule } from '../../core/types';
import { Badge, Banner, Body, Button, Card, EmptyState, ModeIcon, Row, Screen, SectionHeader, Title, useConfirm } from '../../ui/components';
import { dateTime } from '../../ui/format';
import { useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { spacing, type, usePalette } from '../../ui/theme';

export default function SchedulesScreen() {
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

  return (
    <Screen>
      {confirmNode}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Title subtitle={`Times in ${tz}`}>Schedules</Title>
        <Button label="New" icon="add" disabled={!hasModes} onPress={() => router.push('/schedule/editor')} style={{ minHeight: 40 }} />
      </Row>
      {error ? <Banner tone="danger" text={error} /> : null}

      {next && nextMode ? (
        <Card style={{ marginBottom: spacing.md }}>
          <Text style={[type.caption, { color: p.textMuted, textTransform: 'uppercase' }]}>Next activation</Text>
          <Row gap={spacing.md} style={{ marginTop: spacing.sm }}>
            <ModeIcon icon={nextMode.icon} colour={nextMode.colour} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={[type.h3, { color: p.text }]}>{nextMode.name}</Text>
              <Body muted small>
                {dateTime(next.startAt.toISOString())}
                {next.endAt ? ` until ${dateTime(next.endAt.toISOString())}` : ', until you end it'} · {nextSchedule?.scheduleName}
              </Body>
            </View>
          </Row>
        </Card>
      ) : null}

      <Banner
        tone="info"
        text="If you end a scheduled session early, that day's session is over: it will not restart, and any session you start afterwards runs until you end it rather than inheriting the schedule's end time."
      />

      {!hasModes ? (
        <EmptyState icon="calendar-outline" title="Create a mode first" body="Schedules start one of your modes automatically." action={<Button label="Create mode" onPress={() => router.push('/mode/editor')} />} />
      ) : schedules.length === 0 ? (
        <EmptyState icon="calendar-outline" title="No schedules" body="Start a mode automatically, like Study Mode every weekday at 9 AM." action={<Button label="Create schedule" icon="add" onPress={() => router.push('/schedule/editor')} />} />
      ) : (
        <>
          <SectionHeader title={`${schedules.length} schedules`} />
          <View style={{ gap: spacing.md }}>
            {schedules.map((s) => {
              const mode = app.db.snapshot.modes.find((m) => m.id === s.modeId);
              const upcoming = app.schedules.nextForSchedule(s.id);
              return (
                <Card key={s.id} onPress={() => router.push({ pathname: '/schedule/editor', params: { id: s.id } })} accessibilityLabel={`Schedule ${s.scheduleName}`}>
                  <Row gap={spacing.md} style={{ alignItems: 'flex-start' }}>
                    {mode ? <ModeIcon icon={mode.icon} colour={mode.colour} size={40} /> : null}
                    <View style={{ flex: 1, gap: 4 }}>
                      <Text style={[type.h3, { color: p.text, opacity: s.isEnabled ? 1 : 0.5 }]}>{s.scheduleName}</Text>
                      <Body muted small>
                        {mode?.name} · {formatHHmm(s.startTime)}
                        {s.endTime ? `–${formatHHmm(s.endTime)}` : ' (no end time)'}
                      </Body>
                      <Row gap={4} style={{ flexWrap: 'wrap' }}>
                        {WEEKDAY_SHORT.map((d, i) => (
                          <Badge key={d} label={d} tone={s.weekdays.includes(i) ? 'info' : 'neutral'} />
                        ))}
                      </Row>
                      {s.isEnabled && upcoming ? <Body muted small>Next: {dateTime(upcoming.startAt.toISOString())}</Body> : null}
                      {s.timezone !== tz ? <Badge label={s.timezone} tone="warning" /> : null}
                    </View>
                    <Switch accessibilityLabel={`${s.scheduleName} enabled`} value={s.isEnabled} onValueChange={(v) => toggle(s, v)} />
                  </Row>
                </Card>
              );
            })}
          </View>
        </>
      )}
    </Screen>
  );
}
