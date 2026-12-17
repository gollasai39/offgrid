import { router } from 'expo-router';
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { describeError } from '../core/errors';
import { Banner, Body, Button, Card, Row, Screen, SectionHeader, useConfirm } from '../ui/components';
import { dateTime } from '../ui/format';
import { useOffgrid, useOffgridState } from '../ui/OffgridProvider';
import { spacing, type, usePalette } from '../ui/theme';

export default function EmergencyScreen() {
  const app = useOffgrid();
  useOffgridState();
  const p = usePalette();
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmNode, confirm] = useConfirm();
  const state = app.emergency.state();
  const remaining = app.emergency.remaining();
  const session = app.sessions.current();
  const history = app.emergency.history();

  const use = async () => {
    if (!session) return;
    const ok = await confirm({
      title: 'Use an emergency unlock?',
      body: `This ends your ${session.modeSnapshot.name} session right now${session.plannedEndAt ? ', including today’s scheduled session' : ''} and spends 1 of your ${remaining} credits.`,
      bullets: [
        'All restrictions from this session are lifted immediately.',
        'The use is recorded in your session history.',
        'Credits do not refill on their own.',
      ],
      confirmLabel: 'Use 1 credit and unlock',
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    setError(null);
    try {
      const { event } = await app.sessions.emergencyUnlock();
      setDone(`Unlocked. ${event.creditsAfter} emergency ${event.creditsAfter === 1 ? 'unlock' : 'unlocks'} left.`);
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['bottom']}>
      {confirmNode}
      {error ? <Banner tone="danger" text={error} /> : null}
      {done ? <Banner tone="success" text={done} action={<Button label="Done" variant="secondary" onPress={() => router.back()} />} /> : null}

      <Card style={{ alignItems: 'center', paddingVertical: spacing.xl }}>
        <Text style={[type.caption, { color: p.textMuted }]}>EMERGENCY UNLOCKS LEFT</Text>
        <Text accessibilityLabel={`${remaining} emergency unlocks left`} style={[type.mono, { color: p.text }]}>
          {remaining}
        </Text>
        <Body muted small>of {state?.initialCredits ?? 0} granted</Body>
      </Card>

      <Body muted small style={{ marginTop: spacing.md }}>
        An emergency unlock ends the running session immediately, even in Strict Mode. It ends that whole session, not just one app.
      </Body>

      <View style={{ marginTop: spacing.lg }}>
        {session ? (
          <Button label={`Unlock ${session.modeSnapshot.name} now`} variant="danger" icon="medkit" onPress={use} loading={busy} disabled={remaining <= 0} />
        ) : (
          <Banner tone="info" text="No session is running. Emergency unlocks can only be used during a session." />
        )}
        {session && remaining <= 0 ? (
          <Banner tone="warning" text="You have no emergency unlocks left. The session ends at its scheduled time or with your OFFGRID hardware." />
        ) : null}
      </View>

      <SectionHeader title="History" />
      {history.length === 0 ? (
        <Body muted small>No emergency unlocks used.</Body>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {history.map((h) => {
            const s = app.db.snapshot.sessions.find((x) => x.id === h.sessionId);
            return (
              <Row key={h.id} style={{ paddingVertical: 8, justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { color: p.text }]}>{s?.modeSnapshot.name ?? 'Session'}</Text>
                  <Body muted small>{dateTime(h.createdAt)}</Body>
                </View>
                <Text style={[type.small, { color: p.textSecondary }]}>
                  {h.creditsBefore} → {h.creditsAfter}
                </Text>
              </Row>
            );
          })}
        </Card>
      )}
    </Screen>
  );
}
