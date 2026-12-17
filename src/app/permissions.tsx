import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { PermissionHealth } from '../core/enforcement/EnforcementEngine';
import { describeError } from '../core/errors';
import { OffgridEnforcementModule } from '../../modules/offgrid-enforcement';
import { Badge, Banner, Body, Button, Card, LoadingView, Row, Screen, SimulatedBanner } from '../ui/components';
import { useOffgrid } from '../ui/OffgridProvider';
import { spacing, type, usePalette } from '../ui/theme';

export default function PermissionsScreen() {
  const app = useOffgrid();
  const p = usePalette();
  const [health, setHealth] = useState<PermissionHealth[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(() => {
    setError(null);
    app.permissions
      .refresh()
      .then(setHealth)
      .catch((e) => setError(describeError(e)));
  }, [app]);

  useEffect(refresh, [refresh]);

  const fix = async (name: string) => {
    try {
      if (name === 'IOS_FAMILY_CONTROLS') await OffgridEnforcementModule?.requestAuthorization?.();
      else await OffgridEnforcementModule?.openPermissionSettings?.(name);
    } catch (e) {
      setError(describeError(e));
    }
  };

  if (!health && !error) return <LoadingView label="Checking permissions…" />;

  return (
    <Screen edges={['bottom']}>
      {app.enforcement.isSimulated ? <SimulatedBanner text="The development simulator needs no permissions. Install the Android or iOS build to check real permissions." /> : null}
      {error ? <Banner tone="danger" text={error} action={<Button label="Try again" variant="secondary" onPress={refresh} />} /> : null}
      <View style={{ gap: spacing.md }}>
        {(health ?? []).map((h) => (
          <Card key={h.permissionName}>
            <Row style={{ alignItems: 'flex-start' }}>
              <Ionicons name={h.status === 'GRANTED' ? 'checkmark-circle' : 'alert-circle'} size={22} color={h.status === 'GRANTED' ? p.success : h.required ? p.danger : p.warning} />
              <View style={{ flex: 1, gap: 4 }}>
                <Row>
                  <Text style={[type.h3, { color: p.text }]}>{h.label}</Text>
                  <Badge label={h.required ? 'Required' : 'Recommended'} tone={h.required ? 'neutral' : 'info'} />
                </Row>
                <Body muted small>{h.explanation}</Body>
                {h.status !== 'GRANTED' && !app.enforcement.isSimulated ? <Button label="Open settings" variant="secondary" onPress={() => fix(h.permissionName)} style={{ marginTop: spacing.sm, alignSelf: 'flex-start' }} /> : null}
              </View>
            </Row>
          </Card>
        ))}
      </View>
      <Button label="Recheck" variant="ghost" icon="refresh" onPress={refresh} style={{ marginTop: spacing.lg }} />
    </Screen>
  );
}
