import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { describeError } from '../../core/errors';
import { validateModeDraft } from '../../core/modes/validation';
import { formatHHmm, WEEKDAY_SHORT } from '../../core/schedules/time';
import { Banner, Body, Button, Card, EmptyState, HoldButton, ListRow, Row, Screen, SectionHeader, useConfirm } from '../../ui/components';
import { dateTime, relativeDate } from '../../ui/format';
import { useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { spacing, type, usePalette } from '../../ui/theme';
import { RulesPreview } from '../../ui/wizard/steps';

export default function ModeDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const app = useOffgrid();
  const { version } = useOffgridState();
  const p = usePalette();
  const [error, setError] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();

  const data = useMemo(() => {
    try {
      const { mode } = app.modes.get(id);
      const draft = app.modes.toDraft(id);
      return { mode, draft, v: validateModeDraft(draft, app.getConfig()) };
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app, id, version]);

  if (!data) {
    return (
      <Screen edges={[]}>
        <EmptyState icon="alert-circle" title="Mode not found" body="It may have been deleted." action={<Button label="Back to modes" onPress={() => router.back()} />} />
      </Screen>
    );
  }

  const { mode, draft, v } = data;
  const current = app.sessions.current();
  const enforcing = current?.modeId === mode.id;
  const otherRunning = !!current && !enforcing;
  const schedules = app.schedules.list().filter((s) => s.modeId === mode.id);
  const versions = app.modes.versions(mode.id);

  const start = async () => {
    setError(null);
    try {
      await app.activation.activate(mode.id, 'REMOTE');
      router.navigate('/focus');
    } catch (e) {
      setError(describeError(e));
    }
  };

  const edit = (step?: string) => router.push({ pathname: '/mode/editor', params: { id: mode.id, ...(step ? { step } : {}) } });

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(describeError(e));
    }
  };

  return (
    <Screen edges={['bottom']}>
      {confirmNode}
      <Stack.Screen options={{ title: mode.name }} />
      {error ? <Banner tone="danger" text={error} /> : null}

      {enforcing ? (
        <Banner tone="success" text="This mode is running now. Editing and deleting are locked until the session ends." action={<Button label="Open session" variant="secondary" onPress={() => router.navigate('/focus')} />} />
      ) : otherRunning ? (
        <Banner tone="info" text={`${current?.modeSnapshot.name} is running. End it to start this mode.`} />
      ) : (
        <View style={{ marginBottom: spacing.lg }}>
          <HoldButton label={`Hold to start ${mode.name}`} colour={mode.colour} onComplete={start} durationMs={app.getConfig().pressAndHoldMs} />
          <Body muted small style={{ textAlign: 'center', marginTop: 6 }}>
            Press and hold to start. A focus session begins immediately.
          </Body>
        </View>
      )}

      <RulesPreview draft={draft} issues={v.issues.filter((i) => i.severity === 'warning')} targetCount={v.targetCount} max={app.getConfig().maxTargetsPerMode} />

      <SectionHeader title="Configuration" />
      <Card style={{ paddingVertical: 4 }}>
        <ListRow icon="text" label="Name, icon and colour" onPress={enforcing ? undefined : () => edit('Basics')} />
        <ListRow icon="swap-horizontal" label="Mode type" value={mode.modeType === 'BLOCK' ? 'Block' : 'Allow'} onPress={enforcing ? undefined : () => edit('Type')} />
        <ListRow icon="apps" label="Apps" value={String(draft.apps.length)} onPress={enforcing ? undefined : () => edit('Apps')} />
        <ListRow icon="globe-outline" label="Websites" value={mode.allowAllWebsites ? 'All' : String(draft.websites.length)} onPress={enforcing ? undefined : () => edit('Websites')} />
      </Card>
      <Body muted small style={{ marginTop: 6 }}>
        Last used: {relativeDate(mode.lastUsedAt)} · Version {mode.version}
      </Body>

      <SectionHeader title="Schedules" action={<Button label="Add" variant="ghost" icon="add" onPress={() => router.push({ pathname: '/schedule/editor', params: { modeId: mode.id } })} style={{ minHeight: 32 }} />} />
      {schedules.length === 0 ? (
        <Body muted small>No schedules use this mode.</Body>
      ) : (
        <Card style={{ paddingVertical: 4 }}>
          {schedules.map((s) => (
            <ListRow
              key={s.id}
              icon={s.isEnabled ? 'calendar' : 'calendar-outline'}
              label={`${s.scheduleName} · ${s.weekdays.map((d) => WEEKDAY_SHORT[d]).join(' ')}`}
              value={`${formatHHmm(s.startTime)}${s.endTime ? `–${formatHHmm(s.endTime)}` : ''}`}
              onPress={() => router.push({ pathname: '/schedule/editor', params: { id: s.id } })}
            />
          ))}
        </Card>
      )}

      {versions.length > 0 ? (
        <>
          <SectionHeader title="Previous versions" />
          <Card style={{ paddingVertical: 4 }}>
            {versions.slice(0, 5).map((ver) => (
              <Row key={ver.id} style={{ paddingVertical: 8, justifyContent: 'space-between' }}>
                <View style={{ flex: 1 }}>
                  <Text style={[type.body, { color: p.text }]}>Version {ver.version} · {ver.snapshot.mode.name}</Text>
                  <Body muted small>
                    {dateTime(ver.createdAt)} · {ver.snapshot.targets.length} targets
                  </Body>
                </View>
                <Button
                  label="Restore"
                  variant="ghost"
                  disabled={enforcing}
                  onPress={async () => {
                    const ok = await confirm({ title: `Restore version ${ver.version}?`, body: 'Your current setup is kept as a new previous version.', confirmLabel: 'Restore' });
                    if (ok) await run(() => app.modes.restoreVersion(mode.id, ver.version));
                  }}
                />
              </Row>
            ))}
          </Card>
        </>
      ) : null}

      <SectionHeader title="Manage" />
      <Card style={{ paddingVertical: 4 }}>
        <ListRow
          icon="copy-outline"
          label="Duplicate mode"
          onPress={() =>
            run(async () => {
              const copy = await app.modes.duplicate(mode.id);
              router.replace({ pathname: '/mode/[id]', params: { id: copy.id } });
            })
          }
        />
        <ListRow
          icon="trash-outline"
          label="Delete mode"
          danger
          onPress={async () => {
            if (enforcing) {
              setError('End the running session before deleting this mode.');
              return;
            }
            const ok = await confirm({ title: `Delete ${mode.name}?`, body: 'Schedules that use it are deleted too. Focus history is kept.', confirmLabel: 'Delete mode', destructive: true });
            if (ok) await run(async () => {
              await app.modes.delete(mode.id);
              router.back();
            });
          }}
        />
      </Card>
    </Screen>
  );
}
