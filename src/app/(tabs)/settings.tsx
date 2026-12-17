import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import type { PlatformCapabilities } from '../../core/enforcement/EnforcementEngine';
import { describeError } from '../../core/errors';
import { COMMON_TIMEZONES } from '../../core/schedules/time';
import { Badge, Banner, Body, Card, Chip, ListRow, Row, Screen, SectionHeader, SimulatedBanner, Title } from '../../ui/components';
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

      <SectionHeader title="Focus protection" />
      <Card style={{ paddingVertical: 4 }}>
        <ListRow icon="lock-closed-outline" label="Strict Mode" value={settings.strictMode.enabled ? 'On' : 'Off'} onPress={() => router.push('/strict')} />
        <ListRow icon="medkit-outline" label="Emergency unlocks" value={`${app.emergency.remaining()} left`} onPress={() => router.push('/emergency')} />
        <ListRow icon="shield-checkmark-outline" label="Permissions" onPress={() => router.push('/permissions')} />
      </Card>

      <SectionHeader title="Timezone" />
      <Card>
        <Body muted small>
          Schedules and daily insights use this timezone.
        </Body>
        <Row style={{ flexWrap: 'wrap', marginTop: spacing.sm }} gap={6}>
          {COMMON_TIMEZONES.map((tz) => (
            <Chip key={tz} label={tz} selected={settings.timezone === tz} onPress={() => app.setTimezone(tz).catch((e) => setError(describeError(e)))} />
          ))}
        </Row>
      </Card>

      <SectionHeader title="Appearance" />
      <Card>
        <Row gap={6}>
          {(['system', 'light', 'dark'] as const).map((t) => (
            <Chip key={t} label={t[0].toUpperCase() + t.slice(1)} selected={settings.themePreference === t} onPress={() => app.setTheme(t)} />
          ))}
        </Row>
      </Card>

      <SectionHeader title="History and sync" />
      <Card style={{ paddingVertical: 4 }}>
        <ListRow icon="time-outline" label="Session history" value={String(app.db.snapshot.sessions.length)} onPress={() => router.push('/sessions')} />
        <ListRow
          icon={cloudSync ? 'cloud-upload-outline' : 'phone-portrait-outline'}
          label={cloudSync ? (syncing ? 'Syncing…' : 'Sync now') : 'Stored on this device only'}
          value={cloudSync ? `${app.sync.pendingCount()} pending` : undefined}
          onPress={cloudSync ? syncNow : undefined}
        />
      </Card>
      {cloudSync ? (
        <Body muted small style={{ marginTop: 6 }}>
          Last synced: {relativeDate(app.db.snapshot.lastSyncedAt)}
        </Body>
      ) : (
        <Body muted small style={{ marginTop: 6 }}>
          Add EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY to enable cloud sync.
        </Body>
      )}

      {caps ? (
        <>
          <SectionHeader title="What this device can enforce" />
          <Card>
            <Row style={{ flexWrap: 'wrap', marginBottom: spacing.sm }} gap={6}>
              <Badge label={`Platform: ${caps.platform}`} tone={caps.isSimulated ? 'simulated' : 'neutral'} />
              <Badge label={`Apps: ${caps.appBlocking.toLowerCase()}`} />
              <Badge label={`Websites: ${caps.websiteBlocking.toLowerCase()}`} />
              <Badge label={`Schedules: ${caps.scheduledActivation.toLowerCase()}`} />
              <Badge label={`NFC: ${caps.nfc.toLowerCase()}`} />
            </Row>
            {caps.limitations.map((l) => (
              <Text key={l} style={[type.small, { color: p.textSecondary, marginTop: 4 }]}>
                • {l}
              </Text>
            ))}
          </Card>
        </>
      ) : null}
    </Screen>
  );
}
