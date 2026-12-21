import type { BottomTabBarProps } from 'expo-router/js-tabs';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, Text, View } from 'react-native';
import { spacing, type, usePalette } from './theme';

/**
 * Text-only bottom navigation: large bold labels, the current tab in dark
 * text, the others muted, and a small square indicator that glides under
 * the selected label.
 */
export function TabBar({ state, descriptors, navigateToTab, emitter, insets }: BottomTabBarProps) {
  const p = usePalette();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const x = useRef(new Animated.Value(0)).current;
  const current = state.routes[state.index];
  const target = current ? layouts[current.key] : undefined;
  const placed = useRef(false);

  useEffect(() => {
    if (!target) return;
    const to = target.x + target.width / 2 - 3.5;
    if (!placed.current) {
      x.setValue(to);
      placed.current = true;
      return;
    }
    Animated.spring(x, { toValue: to, useNativeDriver: Platform.OS !== 'web', speed: 16, bounciness: 2 }).start();
  }, [target, x]);

  return (
    <View accessibilityRole="tablist" style={{ backgroundColor: 'transparent', paddingTop: spacing.lg + 2, paddingBottom: Math.max(insets.bottom, spacing.md) + spacing.sm }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: spacing.md }}>
        {state.routes.map((route, i) => {
          const focused = i === state.index;
          const label = descriptors[route.key]?.options.title ?? route.name;
          const badge = descriptors[route.key]?.options.tabBarBadge;
          const onPress = () => {
            const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
            if (!focused && !event.defaultPrevented) {
              void Haptics.selectionAsync().catch(() => undefined);
              navigateToTab(route.key);
            }
          };
          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: focused }}
              accessibilityLabel={badge ? `${label}, active session` : label}
              onPress={onPress}
              hitSlop={8}
              onLayout={(e) => {
                const { x: lx, width } = e.nativeEvent.layout;
                setLayouts((prev) => (prev[route.key]?.x === lx && prev[route.key]?.width === width ? prev : { ...prev, [route.key]: { x: lx, width } }));
              }}
              style={({ pressed }) => ({ paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, opacity: pressed ? 0.6 : 1 })}
            >
              <Text style={[type.nav, { fontSize: 17, color: focused ? p.text : p.textMuted }]}>{label}</Text>
              {badge ? <View style={{ position: 'absolute', right: 0, top: 4, width: 6, height: 6, borderRadius: 3, backgroundColor: p.text }} /> : null}
            </Pressable>
          );
        })}
      </View>
      {target ? (
        <Animated.View
          style={{
            position: 'absolute',
            left: spacing.md,
            top: spacing.lg + 2 + 22 + spacing.xs * 2 + 4,
            width: 7,
            height: 7,
            borderRadius: 1.5,
            backgroundColor: p.text,
            transform: [{ translateX: x }],
          }}
        />
      ) : null}
    </View>
  );
}
