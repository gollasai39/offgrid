import {
  Nunito_400Regular,
  Nunito_500Medium,
  Nunito_600SemiBold,
  Nunito_700Bold,
  Nunito_800ExtraBold,
  Nunito_900Black,
  useFonts,
} from '@expo-google-fonts/nunito';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BackButton, ErrorView, LoadingView } from '../ui/components';
import { OffgridProvider, useOffgridState } from '../ui/OffgridProvider';
import { paletteFor, type, usePalette } from '../ui/theme';

function AppGate() {
  const { app, loading, error, retry } = useOffgridState();
  const p = usePalette();
  if (loading && !app) return <LoadingView label="Restoring your focus data…" />;
  if (error && !app) return <ErrorView message={error} onRetry={retry} />;
  return (
    <>
      <StatusBar style={p.scheme === 'dark' ? 'light' : 'dark'} />
      <Stack
        screenOptions={({ navigation }) => ({
          headerStyle: { backgroundColor: p.bg },
          headerTintColor: p.text,
          headerShadowVisible: false,
          headerTitleAlign: 'center',
          headerTitleStyle: { fontFamily: type.h3.fontFamily, fontSize: 18, color: p.text },
          headerLeft: () => (navigation.canGoBack() ? <BackButton onPress={() => navigation.goBack()} /> : null),
          headerBackVisible: false,
          contentStyle: { backgroundColor: p.bg },
          animation: 'fade_from_bottom',
        })}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
        <Stack.Screen name="mode/editor" options={{ title: 'Mode', presentation: 'modal' }} />
        <Stack.Screen name="mode/[id]" options={{ title: 'Mode' }} />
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
  const [fontsLoaded, fontError] = useFonts({
    Nunito_400Regular,
    Nunito_500Medium,
    Nunito_600SemiBold,
    Nunito_700Bold,
    Nunito_800ExtraBold,
    Nunito_900Black,
  });
  // Hold the first frame until the typeface is ready so text never jumps
  // from the system font to Nunito. A font error falls back to the system font.
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: paletteFor('light').bg }} />;
  return (
    <SafeAreaProvider>
      <OffgridProvider>
        <AppGate />
      </OffgridProvider>
    </SafeAreaProvider>
  );
}
