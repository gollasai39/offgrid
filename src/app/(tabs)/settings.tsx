import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { PlatformCapabilities } from '../../core/enforcement/EnforcementEngine';
import { describeError } from '../../core/errors';
import { COMMON_TIMEZONES } from '../../core/schedules/time';
import { Badge, Banner, Card, Chip, ListGroup, ListRow, Row, Screen, SectionHeader, SimulatedBanner, Title } from '../../ui/components';
import { relativeDate } from '../../ui/format';
import { useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { spacing, type, usePalette } from '../../ui/theme';

export default function SettingsScreen() {
  const app = useOffgrid();
  const { simulated, cloudSync } = useOffgridState();
  const p = usePalette();
  const [caps, setCaps] = useState<PlatformCapabilities | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const settings = app.db.snapshot.settings;

  useEffect(() => {
    app.enforcement.getCapabilities().then(setCaps).catch(() => undefined);
  }, [app]);

  const syncNow = async () => {
    setSyncing(true);
    setError(null);
    try {
      const r = await app.sync.flush();
      if (r.offline && app.sync.enabled) setError('You appear to be offline. Changes are saved on this device and will sync later.');
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSyncing(false);
    }
  };

  return (
    <Screen>
      <Title>Settings</Title>
      {simulated ? <SimulatedBanner /> : null}
      {error ? <Banner tone="warning" text={error} /> : null}

      <ListGroup>
        <ListRow
          icon={cloudSync ? 'cloud-outline' : 'person-outline'}
          label="Account"
          description={cloudSync ? `Last synced ${relativeDate(app.db.snapshot.lastSyncedAt).toLowerCase()}` : 'Stored on this device only'}
        />
        {cloudSync ? <ListRow icon="cloud-upload-outline" label={syncing ? 'Syncing…' : 'Sync now'} value={`${app.sync.pendingCount()} pending`} onPress={syncNow} /> : null}
      </ListGroup>
      {!cloudSync ? (
        <Text style={[type.small, { color: p.textSecondary, marginTop: spacing.sm, paddingHorizontal: spacing.xs }]}>
          Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to turn on cloud sync.
        </Text>
      ) : null}

      <ListGroup style={{ marginTop: spacing.lg }}>
        <ListRow icon="create-outline" label="My modes" value={String(app.db.snapshot.modes.length)} onPress={() => router.navigate({ pathname: '/routines', params: { tab: 'modes' } })} />
        <ListRow icon="lock-closed-outline" label="Strict Mode" value={settings.strictMode.enabled ? 'On' : 'Off'} onPress={() => router.push('/strict')} />
        <ListRow icon="medkit-outline" label="Emergency unlock" value={String(app.emergency.remaining())} onPress={() => router.push('/emergency')} />
      </ListGroup>

      <ListGroup style={{ marginTop: spacing.lg }}>
        <ListRow icon="shield-checkmark-outline" label="Permissions" onPress={() => router.push('/permissions')} />
        <ListRow icon="time-outline" label="Session history" value={String(app.db.snapshot.sessions.length)} onPress={() => router.push('/sessions')} />
      </ListGroup>

      <SectionHeader title="Appearance" />
      <Row gap={spacing.sm}>
        {(['system', 'light', 'dark'] as const).map((t) => (
          <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} selected={settings.themePreference === t} onPress={() => app.setTheme(t)} />
        ))}
      </Row>

      <SectionHeader title="Timezone" />
      <Text style={[type.small, { color: p.textSecondary, marginBottom: spacing.md }]}>Schedules and daily activity use this timezone.</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {COMMON_TIMEZONES.map((tz) => (
          <Chip key={tz} label={tz} selected={settings.timezone === tz} onPress={() => app.setTimezone(tz).catch((e) => setError(describeError(e)))} />
        ))}
      </View>

      {caps ? (
        <>
          <SectionHeader title="What this device can enforce" />
          <Card>
            <Row style={{ flexWrap: 'wrap', marginBottom: spacing.md }} gap={6}>
              <Badge label={`Platform: ${caps.platform}`} tone={caps.isSimulated ? 'simulated' : 'neutral'} />
              <Badge label={`Apps: ${caps.appBlocking.toLowerCase()}`} />
              <Badge label={`Websites: ${caps.websiteBlocking.toLowerCase()}`} />
              <Badge label={`Schedules: ${caps.scheduledActivation.toLowerCase()}`} />
              <Badge label={`NFC: ${caps.nfc.toLowerCase()}`} />
            </Row>
            {caps.limitations.map((l) => (
              <Row key={l} gap={10} style={{ alignItems: 'flex-start', marginTop: 6 }}>
                <View style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: p.textSecondary, marginTop: 8 }} />
                <Text style={[type.small, { color: p.textSecondary, flex: 1 }]}>{l}</Text>
              </Row>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
