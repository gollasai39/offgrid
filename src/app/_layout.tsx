import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorView, LoadingView } from '../ui/components';
import { OffgridProvider, useOffgridState } from '../ui/OffgridProvider';
import { usePalette } from '../ui/theme';

function AppGate() {
  const { app, loading, error, retry } = useOffgridState();
  const p = usePalette();
  if (loading && !app) return <LoadingView label="Restoring your focus data…" />;
  if (error && !app) return <ErrorView message={error} onRetry={retry} />;
  return (
    <>
      <StatusBar style={p.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: p.bg },
          headerTintColor: p.text,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: p.bg },
          headerBackTitle: 'Back',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="mode/editor" options={{ title: 'Mode', presentation: 'modal' }} />
        <Stack.Screen name="mode/[id]" options={{ title: 'Mode details' }} />
        <Stack.Screen name="schedule/editor" options={{ title: 'Schedule', presentation: 'modal' }} />
        <Stack.Screen name="strict" options={{ title: 'Strict Mode' }} />
        <Stack.Screen name="emergency" options={{ title: 'Emergency unlock' }} />
        <Stack.Screen name="permissions" options={{ title: 'Permissions' }} />
        <Stack.Screen name="sessions" options={{ title: 'Sessions' }} />
      </Stack>
    </>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <OffgridProvider>
        <AppGate />
      </OffgridProvider>
    </SafeAreaProvider>
  );
}
