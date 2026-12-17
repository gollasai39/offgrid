import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { formatClock } from '../../core/analytics/AnalyticsService';
import type { EnforcementStatus } from '../../core/enforcement/EnforcementEngine';
import { describeError } from '../../core/errors';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Chip,
  EmptyState,
  HoldButton,
  ModeIcon,
  Row,
  Screen,
  SectionHeader,
  SimulatedBanner,
  Title,
  useConfirm,
} from '../../ui/components';
import { SOURCE_LABEL, timeOf } from '../../ui/format';
import { useNow, useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { radius, spacing, type, usePalette, withAlpha } from '../../ui/theme';

export default function FocusScreen() {
  const app = useOffgrid();
  const { simulated } = useOffgridState();
  const p = usePalette();
  const now = useNow();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<EnforcementStatus | null>(null);
  const [simModeId, setSimModeId] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();

  const session = app.sessions.current();
  const modes = app.modes.list({ sort: 'lastUsed' });
  const cfg = app.getConfig();

  useEffect(() => {
    let live = true;
    app.enforcement
      .getStatus()
      .then((s) => live && setStatus(s))
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, [app, session?.id, session?.sessionStatus]);

  const act = async (fn: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  };

  const endSession = async () => {
    if (!session) return;
    await act(async () => {
      await app.sessions.requestUnlock('APP');
      const scheduled = !!session.plannedEndAt;
      const ok = await confirm({
        title: `End ${session.modeSnapshot.name}?`,
        body: scheduled
          ? `This ends today's scheduled session now, before ${timeOf(session.plannedEndAt as string)}.`
          : 'Your apps and websites will be available again.',
        bullets: scheduled
          ? [
              'This scheduled session will not restart today.',
              `If you start another session now, it will not end automatically at ${timeOf(session.plannedEndAt as string)}. It runs until you end it.`,
            ]
          : undefined,
        confirmLabel: 'End session',
        destructive: true,
      });
      if (ok) await app.activation.deactivate('APP');
      else await app.sessions.cancelUnlock();
    });
  };

  // ---------- No session ----------
  if (!session) {
    const simTarget = simModeId ?? modes[0]?.mode.id ?? null;
    return (
      <Screen>
        {confirmNode}
        <Title subtitle="Start a mode to begin a focus session.">Focus</Title>
        {error ? <Banner tone="danger" text={error} /> : null}
        {modes.length === 0 ? (
          <EmptyState icon="radio-button-off" title="No modes yet" body="Create a mode first, then start it here." action={<Button label="Create mode" onPress={() => router.push('/mode/editor')} />} />
        ) : (
          <View style={{ gap: spacing.md }}>
            {modes.slice(0, 6).map(({ mode, targetCount }) => (
              <Card key={mode.id}>
                <Row gap={spacing.md} style={{ marginBottom: spacing.md }}>
                  <ModeIcon icon={mode.icon} colour={mode.colour} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.h3, { color: p.text }]}>{mode.name}</Text>
                    <Body muted small>
                      {mode.modeType === 'BLOCK' ? 'Blocks' : 'Allows only'} {targetCount} targets
                    </Body>
                  </View>
                </Row>
                <HoldButton label="Hold to start" colour={mode.colour} durationMs={cfg.pressAndHoldMs} disabled={busy} onComplete={() => act(() => app.activation.activate(mode.id, 'REMOTE'))} />
              </Card>
            ))}
          </View>
        )}

        {cfg.devSimulatorEnabled && modes.length > 0 ? (
          <>
            <SectionHeader title="Development simulator" />
            <Card style={{ borderColor: p.simulated, borderWidth: 1, borderStyle: 'dashed' }}>
              <Row style={{ marginBottom: spacing.sm }}>
                <Ionicons name="flask" size={18} color={p.simulated} />
                <Text style={[type.h3, { color: p.simulated }]}>Simulated hardware action</Text>
              </Row>
              <Body muted small>
                Stands in for tapping the OFFGRID hardware until NFC support exists. No real card is scanned. Sessions started here are recorded as “Simulated”.
              </Body>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: spacing.md }}>
                {modes.map(({ mode }) => (
                  <Chip key={mode.id} label={mode.name} selected={simTarget === mode.id} colour={mode.colour} onPress={() => setSimModeId(mode.id)} />
                ))}
              </View>
              <Button label="Start Focus (simulated tap)" icon="flask" variant="secondary" disabled={!simTarget || busy} onPress={() => simTarget && act(() => app.activation.simulateHardwareTap(simTarget))} />
            </Card>
          </>
        ) : null}
      </Screen>
    );
  }

  // ---------- Active session ----------
  const elapsed = app.sessions.elapsedSeconds(session, now);
  const remaining = session.plannedEndAt ? Math.max(0, Math.floor((Date.parse(session.plannedEndAt) - now.getTime()) / 1000)) : null;
  const endCheck = app.sessions.canEndFromApp();
  const colour = session.modeSnapshot.colour;

  return (
    <Screen>
      {confirmNode}
      {simulated || status?.isSimulated ? <SimulatedBanner /> : null}
      {error ? <Banner tone="danger" text={error} /> : null}
      {!session.enforcementHealthy || (status?.problems.length ?? 0) > 0 ? (
        <Banner
          tone="warning"
          text={session.failureReason ?? status?.problems.join(' ') ?? 'Restrictions may not be fully applied.'}
          action={<Button label="Check permissions" variant="secondary" onPress={() => router.push('/permissions')} />}
        />
      ) : null}

      <View
        style={{
          alignItems: 'center',
          paddingVertical: spacing.xxl,
          borderRadius: radius.xl,
          backgroundColor: withAlpha(colour, 0.12),
          marginBottom: spacing.lg,
        }}
      >
        <ModeIcon icon={session.modeSnapshot.icon} colour={colour} size={64} />
        <Text style={[type.h2, { color: p.text, marginTop: spacing.md }]}>{session.modeSnapshot.name}</Text>
        <Text accessibilityLabel={`Elapsed ${Math.floor(elapsed / 60)} minutes`} style={[type.mono, { color: p.text, marginVertical: spacing.sm }]}>
          {formatClock(elapsed)}
        </Text>
        <Row style={{ flexWrap: 'wrap', justifyContent: 'center' }} gap={6}>
          <Badge label={session.sessionStatus === 'ACTIVATING' ? 'Starting…' : 'Active'} tone="success" icon="radio-button-on" />
          <Badge label={SOURCE_LABEL[session.activationSource]} tone={session.activationSource === 'SIMULATION' ? 'simulated' : 'neutral'} />
          {session.strict ? <Badge label="Strict" tone="warning" icon="lock-closed" /> : null}
        </Row>
        <Body muted small style={{ marginTop: spacing.sm }}>
          Started {timeOf(session.startedAt)}
          {remaining !== null ? ` · Ends ${timeOf(session.plannedEndAt as string)} (${formatClock(remaining)} left)` : ' · Runs until you end it'}
        </Body>
      </View>

      {session.plannedEndAt ? (
        <Banner
          tone="info"
          text="Scheduled session. Ending it early finishes today's occurrence: it will not restart, and a new session you start afterwards will not inherit this end time."
        />
      ) : null}

      {endCheck.allowed ? (
        <HoldButton label="Hold to end session" colour={p.danger} durationMs={cfg.pressAndHoldMs} disabled={busy} onComplete={endSession} />
      ) : (
        <Card>
          <Row style={{ alignItems: 'flex-start' }}>
            <Ionicons name="lock-closed" size={18} color={p.warning} />
            <Body small style={{ flex: 1 }}>
              {endCheck.reason}
            </Body>
          </Row>
        </Card>
      )}

      <View style={{ marginTop: spacing.md, gap: spacing.sm }}>
        <Button label={`Emergency unlock (${app.emergency.remaining()} left)`} variant="ghost" icon="medkit-outline" onPress={() => router.push('/emergency')} />
        {cfg.devSimulatorEnabled ? (
          <Button label="End Focus (simulated hardware tap)" variant="secondary" icon="flask" disabled={busy} onPress={() => act(() => app.activation.deactivate('SIMULATED_HARDWARE'))} />
        ) : null}
      </View>
    </Screen>
  );
}
