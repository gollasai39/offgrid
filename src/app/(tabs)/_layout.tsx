import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router/js-tabs';
import React from 'react';
import { useOffgrid } from '../../ui/OffgridProvider';
import { usePalette } from '../../ui/theme';

export default function TabsLayout() {
  const p = usePalette();
  const app = useOffgrid();
  const active = !!app.sessions.current();
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: p.text,
        tabBarInactiveTintColor: p.textMuted,
        tabBarStyle: { backgroundColor: p.surface, borderTopColor: p.border },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Modes', tabBarIcon: ({ color, size }) => <Ionicons name="layers" color={color as string} size={size} /> }} />
      <Tabs.Screen
        name="focus"
        options={{
          title: 'Focus',
          tabBarBadge: active ? '●' : undefined,
          tabBarIcon: ({ color, size }) => <Ionicons name={active ? 'radio-button-on' : 'radio-button-off'} color={color as string} size={size} />,
        }}
      />
      <Tabs.Screen name="schedules" options={{ title: 'Schedules', tabBarIcon: ({ color, size }) => <Ionicons name="calendar" color={color as string} size={size} /> }} />
      <Tabs.Screen name="insights" options={{ title: 'Insights', tabBarIcon: ({ color, size }) => <Ionicons name="stats-chart" color={color as string} size={size} /> }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ color, size }) => <Ionicons name="settings" color={color as string} size={size} /> }} />
    </Tabs>
  );
}
