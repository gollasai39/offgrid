import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { Platform, View } from 'react-native';
import { useOffgrid } from '../../ui/OffgridProvider';
import { TabBar } from '../../ui/TabBar';
import { radius, usePalette } from '../../ui/theme';

export default function TabsLayout() {
  const p = usePalette();
  const app = useOffgrid();
  const active = !!app.sessions.current();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <Tabs
        tabBar={(props) => <TabBar {...props} />}
        screenOptions={{
          headerShown: false,
          animation: 'fade',
          // Each tab sits on a soft "sheet" with rounded bottom corners that
          // floats just above the navigation.
          sceneStyle: {
            backgroundColor: p.bg,
            borderBottomLeftRadius: radius.sheet + 8,
            borderBottomRightRadius: radius.sheet + 8,
            overflow: Platform.OS === 'web' ? 'hidden' : 'visible',
            boxShadow: `0px 14px 28px ${p.shadow}`,
          },
        }}
      >
        <Tabs.Screen name="index" options={{ title: 'Offgrid', tabBarBadge: active ? '●' : undefined }} />
        <Tabs.Screen name="routines" options={{ title: 'Routines' }} />
        <Tabs.Screen name="activity" options={{ title: 'Activity' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </View>
  );
}
