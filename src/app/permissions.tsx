import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import type { PermissionHealth } from '../core/enforcement/EnforcementEngine';
import { describeError } from '../core/errors';
import { OffgridEnforcementModule } from '../../modules/offgrid-enforcement';
import { Banner, Button, Card, Checkbox, FadeIn, LinkButton, LoadingView, Screen, SimulatedPill, Title } from '../ui/components';
import { markOnboarded } from '../ui/onboarding';
import { useOffgrid } from '../ui/OffgridProvider';
import { spacing, type, usePalette } from '../ui/theme';

/**
 * Permissions, shown once as the first-run onboarding step and afterwards
 * from Settings. Each card is one permission with a square check showing
 * whether it is granted; tapping an unchecked card opens the system setting.
 */
export default function PermissionsScreen() {
  const app = useOffgrid();
  const p = usePalette();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const isOnboarding = onboarding === '1';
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
    if (app.enforcement.isSimulated) return;
    try {
      if (name === 'IOS_FAMILY_CONTROLS') await OffgridEnforcementModule?.requestAuthorization?.();
      else await OffgridEnforcementModule?.openPermissionSettings?.(name);
    } catch (e) {
      setError(describeError(e));
    }
  };

  const finish = async () => {
    if (isOnboarding) {
      await markOnboarded();
      router.dismissTo('/');
    } else router.back();
  };

  if (!health && !error) return <LoadingView label="Checking permissions…" />;
  const missingRequired = (health ?? []).some((h) => h.required && h.status !== 'GRANTED');

  return (
    <Screen
      edges={isOnboarding ? ['top', 'bottom'] : ['bottom']}
      footer={
        <View style={{ gap: spacing.xs }}>
          <Button label={isOnboarding ? 'Continue' : 'Done'} onPress={finish} />
          {isOnboarding && missingRequired && !app.enforcement.isSimulated ? <LinkButton label="Not now" muted onPress={finish} /> : null}
        </View>
      }
    >
      <Stack.Screen options={{ headerShown: !isOnboarding, title: 'Permissions', gestureEnabled: !isOnboarding }} />
      <View style={{ paddingTop: isOnboarding ? spacing.xl : 0 }}>
        <Title subtitle={app.enforcement.isSimulated ? undefined : 'Tap an unchecked card to grant it in system settings.'}>OFFGRID needs a few permissions to work</Title>
      </View>
      {app.enforcement.isSimulated ? (
        <View style={{ marginTop: -spacing.sm, marginBottom: spacing.xl }}>
          <SimulatedPill text="Simulator · no permissions needed here" />
        </View>
      ) : null}
      {error ? <Banner tone="danger" text={error} action={<Button label="Try again" size="sm" variant="secondary" onPress={refresh} />} /> : null}
      <View style={{ gap: spacing.md }}>
        {(health ?? []).map((h, i) => {
          const granted = h.status === 'GRANTED';
          return (
            <FadeIn key={h.permissionName} delay={i * 50}>
              <Card
                onPress={granted ? undefined : () => fix(h.permissionName)}
                accessibilityLabel={`${h.label}, ${granted ? 'granted' : 'not granted'}${h.required ? '' : ', optional'}`}
                style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg, paddingVertical: spacing.xl - 2 }}
              >
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={[type.h3, { color: p.text }]}>{h.label}</Text>
                  <Text style={[type.small, { fontSize: 15, lineHeight: 22, color: p.textSecondary }]}>
                    {h.required ? '' : 'Optional. '}
                    {h.explanation}
                  </Text>
                </View>
                <View style={{ paddingTop: 2 }}>
                  <Checkbox checked={granted} />
                </View>
              </Card>
            </FadeIn>
          );
        })}
      </View>
      {!isOnboarding ? <LinkButton label="Recheck" icon="refresh" muted onPress={refresh} style={{ marginTop: spacing.lg }} /> : null}
    </Screen>
  );
}
