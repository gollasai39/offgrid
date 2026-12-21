import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { EnforcementStatus } from '../../core/enforcement/EnforcementEngine';
import { describeError } from '../../core/errors';
import { Badge, Banner, Button, FadeIn, HoldButton, LinkButton, Row, SimulatedPill, useConfirm } from '../../ui/components';
import { OffgridDevice, PageDots } from '../../ui/Device';
import { elapsedLabel, hoursMinutes, plural, SOURCE_LABEL, timeOf } from '../../ui/format';
import { hasOnboarded } from '../../ui/onboarding';
import { useNow, useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { font, radius, SCREEN_MARGIN, softShadow, spacing, type, usePalette } from '../../ui/theme';

/**
 * Home: the OFFGRID device is the centre of attention. Idle, it shows the
 * selected mode with arrows to switch between modes and a hold-to-start
 * control. During a session it shows the running time and the controls to
 * end it.
 */
export default function HomeScreen() {
  const app = useOffgrid();
  const { simulated, startup, version } = useOffgridState();
  const p = usePalette();
  const now = useNow();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<EnforcementStatus | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();

  const session = app.sessions.current();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const modes = useMemo(() => app.modes.list({ sort: 'created' }), [app, version]);
  const cfg = app.getConfig();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todaySeconds = useMemo(() => app.analytics.summary({ days: 1 }).daily[0]?.seconds ?? 0, [app, version]);

  useEffect(() => {
    hasOnboarded().then((done) => {
      if (!done) router.push({ pathname: '/permissions', params: { onboarding: '1' } });
    });
  }, []);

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

  // Default to the most recently used mode; arrows then move through all modes.
  const recent = modes.reduce((best, m, i) => ((m.mode.lastUsedAt ?? '') > (modes[best]?.mode.lastUsedAt ?? '') ? i : best), 0);
  const picked = modes.findIndex((m) => m.mode.id === selectedId);
  const index = picked >= 0 ? picked : recent;
  const current = modes[index];
  const step = (d: number) => {
    if (modes.length < 2) return;
    setSelectedId(modes[(index + d + modes.length) % modes.length].mode.id);
  };

  // ---------- Active session ----------
  if (session) {
    const elapsed = app.sessions.elapsedSeconds(session, now);
    const remaining = session.plannedEndAt ? Math.max(0, Math.floor((Date.parse(session.plannedEndAt) - now.getTime()) / 1000)) : null;
    const endCheck = app.sessions.canEndFromApp();
    const unhealthy = !session.enforcementHealthy || (status?.problems.length ?? 0) > 0;
    return (
      <HomeFrame>
        {confirmNode}
        <View style={{ alignItems: 'center', gap: spacing.xs }}>
          <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary }]}>You've been offgrid for</Text>
          <Text accessibilityLabel={`Elapsed ${Math.floor(elapsed / 60)} minutes`} style={[type.display, { color: p.text, fontVariant: ['tabular-nums'] }]}>
            {elapsedLabel(elapsed)}
          </Text>
        </View>

        {error ? <View style={{ marginTop: spacing.lg }}><Banner tone="danger" text={error} /></View> : null}
        {unhealthy ? (
          <View style={{ marginTop: spacing.lg }}>
            <Banner
              tone="warning"
              text={session.failureReason ?? status?.problems.join(' ') ?? 'Restrictions may not be fully applied.'}
              action={<Button label="Check permissions" size="sm" variant="secondary" onPress={() => router.push('/permissions')} />}
            />
          </View>
        ) : null}

        <View style={{ alignItems: 'center', marginVertical: spacing.xl }}>
          <OffgridDevice active size={220} />
        </View>

        <FadeIn style={{ alignItems: 'center', gap: spacing.sm }}>
          <Text style={[type.title, { color: p.text, textAlign: 'center' }]}>{session.modeSnapshot.name}</Text>
          <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary, textAlign: 'center' }]}>
            {session.sessionStatus === 'ACTIVATING' ? 'Starting… · ' : ''}Started {timeOf(session.startedAt)}
            {remaining !== null ? ` · Ends ${timeOf(session.plannedEndAt as string)}` : ' · Runs until you end it'}
          </Text>
          <Row style={{ flexWrap: 'wrap', justifyContent: 'center', marginTop: spacing.xs }} gap={6}>
            <Badge label={SOURCE_LABEL[session.activationSource]} tone={session.activationSource === 'SIMULATION' ? 'simulated' : 'neutral'} icon={session.activationSource === 'SIMULATION' ? 'flask-outline' : undefined} />
            {session.strict ? <Badge label="Strict" icon="lock-closed" /> : null}
            {remaining !== null ? <Badge label={`${hoursMinutes(remaining)} left`} icon="time-outline" /> : null}
          </Row>
          {session.plannedEndAt ? (
            <Text style={[type.small, { color: p.textSecondary, textAlign: 'center', marginTop: spacing.sm, paddingHorizontal: spacing.md }]}>
              Ending early finishes today's scheduled session. It won't restart, and a new session won't inherit this end time.
            </Text>
          ) : null}
        </FadeIn>

        <View style={{ flexGrow: 1, minHeight: spacing.xl }} />

        {endCheck.allowed ? (
          <HoldButton label="Hold to end session" variant="solid" durationMs={cfg.pressAndHoldMs} disabled={busy} onComplete={endSession} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', backgroundColor: p.surface, borderRadius: radius.lg, padding: spacing.lg, ...softShadow(p) }}>
            <Ionicons name="lock-closed" size={18} color={p.text} style={{ marginTop: 1 }} />
            <Text style={[type.small, { color: p.text, flex: 1 }]}>{endCheck.reason}</Text>
          </View>
        )}
        <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
          <LinkButton label={`Emergency unlock · ${app.emergency.remaining()} left`} muted onPress={() => router.push('/emergency')} />
          {cfg.devSimulatorEnabled ? (
            <LinkButton label="End Focus (simulated hardware tap)" icon="flask-outline" muted onPress={() => act(() => app.activation.deactivate('SIMULATED_HARDWARE'))} />
          ) : null}
          {simulated || status?.isSimulated ? <SimulatedPill /> : null}
        </View>
      </HomeFrame>
    );
  }

  // ---------- No modes ----------
  if (!current) {
    return (
      <HomeFrame>
        <TodayPill seconds={todaySeconds} />
        <View style={{ alignItems: 'center', marginTop: spacing.xxl, marginBottom: spacing.xl }}>
          <OffgridDevice size={220} />
        </View>
        <Text style={[type.title, { color: p.text, textAlign: 'center' }]}>No modes yet</Text>
        <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary, textAlign: 'center', marginTop: spacing.sm }]}>
          A mode is the set of apps and websites to block while you're offgrid.
        </Text>
        <View style={{ flexGrow: 1, minHeight: spacing.xl }} />
        <Button label="Create your first mode" onPress={() => router.push('/mode/editor')} />
      </HomeFrame>
    );
  }

  // ---------- Idle ----------
  const m = current;
  const verb = m.mode.modeType === 'BLOCK' ? 'Blocks' : 'Allows only';
  const sites = m.mode.allowAllWebsites ? 'all sites' : plural(m.websiteCount, 'site');
  return (
    <HomeFrame>
      {confirmNode}
      <TodayPill seconds={todaySeconds} />
      {startup?.recovery.message ? <View style={{ marginTop: spacing.lg }}><Banner tone="warning" text={startup.recovery.message} /></View> : null}
      {error ? <View style={{ marginTop: spacing.lg }}><Banner tone="danger" text={error} /></View> : null}

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.xl }}>
        <Arrow dir="back" onPress={() => step(-1)} hidden={modes.length < 2} />
        <OffgridDevice key={m.mode.id} size={220} />
        <Arrow dir="forward" onPress={() => step(1)} hidden={modes.length < 2} />
      </View>

      <Row style={{ justifyContent: 'center', marginTop: spacing.md }} gap={10}>
        <PageDots count={modes.length} index={index} />
        {modes.length < cfg.maxModesPerUser ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Create a mode" hitSlop={10} onPress={() => router.push('/mode/editor')}>
            <Ionicons name="add" size={18} color={p.text} />
          </Pressable>
        ) : null}
      </Row>

      <FadeIn key={m.mode.id} style={{ alignItems: 'center', marginTop: spacing.xl, gap: spacing.xs }}>
        <Text numberOfLines={1} style={[type.display, { color: p.text, textAlign: 'center' }]}>
          {m.mode.name}
        </Text>
        <Text style={[type.body, { fontSize: 17, fontFamily: font.bold, color: p.textSecondary, textAlign: 'center' }]}>
          {verb} {plural(m.appCount, 'app')} and {sites}
        </Text>
        <LinkButton label="Manage modes" chevron onPress={() => router.navigate({ pathname: '/routines', params: { tab: 'modes' } })} style={{ marginTop: spacing.md }} />
      </FadeIn>

      <View style={{ flexGrow: 1, minHeight: spacing.xl }} />

      <HoldButton
        label="Hold to go offgrid"
        holdingLabel={`Starting ${m.mode.name}…`}
        durationMs={cfg.pressAndHoldMs}
        disabled={busy}
        onComplete={() => act(() => app.activation.activate(m.mode.id, 'REMOTE'))}
      />
      {cfg.devSimulatorEnabled ? (
        <View style={{ alignItems: 'center', marginTop: spacing.sm }}>
          <LinkButton label="Simulate hardware tap" icon="flask-outline" muted onPress={() => act(() => app.activation.simulateHardwareTap(m.mode.id))} />
          {simulated ? <SimulatedPill /> : null}
        </View>
      ) : null}
    </HomeFrame>
  );
}

function HomeFrame({ children }: { children: React.ReactNode }) {
  const p = usePalette();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: p.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ flexGrow: 1, paddingHorizontal: SCREEN_MARGIN, paddingTop: spacing.xl, paddingBottom: spacing.xl }} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

function TodayPill({ seconds }: { seconds: number }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${hoursMinutes(seconds)} offgrid today. Open activity.`}
      onPress={() => router.navigate('/activity')}
      style={({ pressed }) => ({ alignSelf: 'center', flexDirection: 'row', alignItems: 'baseline', gap: 10, backgroundColor: p.surface, borderRadius: radius.lg, paddingHorizontal: spacing.xl, paddingVertical: spacing.md + 2, opacity: pressed ? 0.7 : 1, ...softShadow(p) })}
    >
      <Text style={[type.h2, { color: p.text, fontVariant: ['tabular-nums'] }]}>{hoursMinutes(seconds)}</Text>
      <Text style={[type.body, { fontFamily: font.extrabold, color: p.textSecondary }]}>today</Text>
    </Pressable>
  );
}

function Arrow({ dir, onPress, hidden }: { dir: 'back' | 'forward'; onPress: () => void; hidden?: boolean }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir === 'back' ? 'Previous mode' : 'Next mode'}
      disabled={hidden}
      hitSlop={12}
      onPress={onPress}
      style={({ pressed }) => ({ width: 36, height: 48, alignItems: 'center', justifyContent: 'center', opacity: hidden ? 0 : pressed ? 0.4 : 1 })}
    >
      <Ionicons name={dir === 'back' ? 'chevron-back' : 'chevron-forward'} size={30} color={p.text} />
    </Pressable>
  );
}
