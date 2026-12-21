import { router, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { View } from 'react-native';
import { Screen, SegmentedTabs, Title } from '../../ui/components';
import { ModesPanel } from '../../ui/panels/ModesPanel';
import { SchedulesPanel } from '../../ui/panels/SchedulesPanel';
import { SCREEN_MARGIN } from '../../ui/theme';

type Tab = 'schedules' | 'modes';

/** Routines: schedules that start modes automatically, and the modes themselves. */
export default function RoutinesScreen() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const tab: Tab = params.tab === 'modes' ? 'modes' : 'schedules';
  return (
    <Screen padded={false} contentStyle={{ paddingTop: 24, paddingBottom: 48 }}>
      <Title>Routines</Title>
      <View style={{ paddingHorizontal: SCREEN_MARGIN / 2 }}>
      <SegmentedTabs<Tab>
        tabs={[
          { key: 'schedules', label: 'Schedules' },
          { key: 'modes', label: 'Modes' },
        ]}
        value={tab}
        onChange={(k) => router.setParams({ tab: k })}
      />
      </View>
      <View style={{ paddingHorizontal: SCREEN_MARGIN }}>{tab === 'schedules' ? <SchedulesPanel /> : <ModesPanel />}</View>
    </Screen>
  );
}
