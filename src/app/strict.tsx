import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { describeError } from '../core/errors';
import { STRICT_MODE_WARNING, type StrictReadiness } from '../core/strict/StrictModeService';
import { Banner, Body, Button, Card, LoadingView, Row, Screen, SectionHeader, ToggleRow, useConfirm } from '../ui/components';
import { useOffgrid, useOffgridState } from '../ui/OffgridProvider';
import { spacing, type, usePalette } from '../ui/theme';

export default function StrictModeScreen() {
  const app = useOffgrid();
  useOffgridState();
  const p = usePalette();
  const [readiness, setReadiness] = useState<StrictReadiness | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();
  const settings = app.strict.settings();
  const running = app.sessions.current();
  const offCheck = app.strict.canChange(false);

  const load = () => app.strict.readiness().then(setReadiness).catch((e) => setError(describeError(e)));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);

  const toggle = async (value: boolean) => {
    setError(null);
    try {
      if (value) {
        const ok = await confirm({
          title: 'Turn on Strict Mode?',
          body: running ? `This also applies to the running ${running.modeSnapshot.name} session.` : 'This applies to every session you start from now on.',
          bullets: STRICT_MODE_WARNING,
          confirmLabel: 'I understand, turn on',
          destructive: true,
        });
        if (!ok) return;
        await app.strict.setEnabled(true, { acknowledgedWarning: true });
      } else {
        await app.strict.setEnabled(false);
      }
    } catch (e) {
      setError(describeError(e));
    }
  };

  if (!readiness) return <LoadingView label="Checking permissions…" />;

  return (
    <Screen edges={['bottom']}>
      {confirmNode}
      {error ? <Banner tone="danger" text={error} /> : null}
      <Card>
        <ToggleRow
          label="Strict Mode"
          description={settings.enabled ? 'On. The End button is disabled during sessions.' : 'Off. You can end sessions from the app.'}
          value={settings.enabled}
          onValueChange={toggle}
          disabled={settings.enabled && !offCheck.allowed}
        />
        {settings.enabled && !offCheck.allowed ? <Body small style={{ color: p.warning, marginTop: spacing.sm }}>{offCheck.reason}</Body> : null}
      </Card>

      <SectionHeader title="What Strict Mode does" />
      <Card>
        {STRICT_MODE_WARNING.map((w) => (
          <Row key={w} gap={10} style={{ alignItems: 'flex-start', paddingVertical: 5 }}>
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: p.text, marginTop: 8 }} />
            <Text style={[type.small, { color: p.text, flex: 1 }]}>{w}</Text>
          </Row>
        ))}
      </Card>

      <SectionHeader title="Permission health" action={<Button label="Recheck" size="sm" variant="secondary" onPress={load} />} />
      {readiness.ready ? (
        <Banner tone="success" text="Everything Strict Mode relies on is in place." />
      ) : (
        <Banner tone="warning" text={`Missing: ${readiness.missing.map((m) => m.label).join(', ')}. Sessions cannot be enforced until these are granted.`} action={<Button label="Fix permissions" size="sm" variant="secondary" onPress={() => router.push('/permissions')} />} />
      )}
      <Card>
        {readiness.permissions.map((perm) => (
          <Row key={perm.permissionName} gap={spacing.md} style={{ paddingVertical: 8, alignItems: 'flex-start' }}>
            <Ionicons name={perm.status === 'GRANTED' ? 'checkmark-circle' : 'close-circle-outline'} size={20} color={perm.status === 'GRANTED' ? p.text : p.danger} />
            <View style={{ flex: 1 }}>
              <Text style={[type.h3, { fontSize: 17, color: p.text }]}>{perm.label}</Text>
              <Body muted small>{perm.explanation}</Body>
            </View>
          </Row>
        ))}
      </Card>

      <SectionHeader title="Platform limits" />
      <Card>
        {readiness.limitations.map((l) => (
          <Row key={l} gap={10} style={{ alignItems: 'flex-start', marginBottom: 8 }}>
            <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: p.textSecondary, marginTop: 8 }} />
            <Text style={[type.small, { color: p.textSecondary, flex: 1 }]}>{l}</Text>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
