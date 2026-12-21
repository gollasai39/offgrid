import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { font, usePalette } from './theme';

/**
 * The OFFGRID puck: an original, product-style illustration drawn in SVG.
 * A soft-cornered square with a recessed circular dial and a debossed
 * wordmark. `active` switches it to the dark "offgrid" colourway with a
 * lit status dot.
 */
export function OffgridDevice({ size = 230, active = false }: { size?: number; active?: boolean }) {
  const p = usePalette();
  const lift = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    lift.setValue(0);
    Animated.timing(lift, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' }).start();
  }, [active, lift]);

  const dark = active || p.scheme === 'dark';
  const c = dark
    ? { top: '#3A3737', bottom: '#232121', side: '#151414', rim: 'rgba(255,255,255,0.10)', dialA: '#201E1E', dialB: '#353232', grooveHi: 'rgba(255,255,255,0.12)', grooveLo: 'rgba(0,0,0,0.55)', mark: 'rgba(255,255,255,0.20)', markHi: 'rgba(0,0,0,0.6)' }
    : { top: '#F1EDEC', bottom: '#D6CFCE', side: '#BDB4B3', rim: 'rgba(255,255,255,0.75)', dialA: '#D3CCCB', dialB: '#ECE7E6', grooveHi: 'rgba(255,255,255,0.9)', grooveLo: 'rgba(120,108,106,0.35)', mark: 'rgba(110,100,98,0.45)', markHi: 'rgba(255,255,255,0.85)' };

  return (
    <Animated.View
      accessibilityRole="image"
      accessibilityLabel={active ? 'OFFGRID device, active' : 'OFFGRID device'}
      style={{
        width: size,
        height: size,
        opacity: lift.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
        transform: [{ scale: lift.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 240 240">
        <Defs>
          <RadialGradient id="shadow" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#3A2F2E" stopOpacity={dark ? 0.35 : 0.22} />
            <Stop offset="1" stopColor="#3A2F2E" stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="face" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c.top} />
            <Stop offset="1" stopColor={c.bottom} />
          </LinearGradient>
          <LinearGradient id="dial" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c.dialA} />
            <Stop offset="1" stopColor={c.dialB} />
          </LinearGradient>
          <LinearGradient id="grooveTop" x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={c.grooveLo} />
            <Stop offset="0.5" stopColor={c.grooveLo} stopOpacity={0} />
            <Stop offset="1" stopColor={c.grooveHi} />
          </LinearGradient>
          <RadialGradient id="led" cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#FFF6EC" stopOpacity={1} />
            <Stop offset="1" stopColor="#FFF6EC" stopOpacity={0} />
          </RadialGradient>
        </Defs>

        {/* Ground shadow */}
        <Ellipse cx="120" cy="214" rx="92" ry="14" fill="url(#shadow)" />

        {/* Body thickness */}
        <Rect x="24" y="30" width="192" height="182" rx="58" fill={c.side} />
        {/* Top face */}
        <Rect x="24" y="22" width="192" height="182" rx="58" fill="url(#face)" />
        <Rect x="25.5" y="23.5" width="189" height="179" rx="56.5" fill="none" stroke={c.rim} strokeWidth={1.5} />

        {/* Recessed dial */}
        <G>
          <Circle cx="120" cy="113" r="60" fill="url(#dial)" />
          <Circle cx="120" cy="113" r="60" fill="none" stroke="url(#grooveTop)" strokeWidth={3} />
          <Circle cx="120" cy="113" r="47" fill="none" stroke={c.grooveLo} strokeOpacity={0.5} strokeWidth={1} />
        </G>

        {/* Debossed wordmark */}
        <SvgText x="120" y="119.5" fontFamily={font.black} fontSize="15" letterSpacing="2.4" textAnchor="middle" fill={c.markHi}>
          OFFGRID
        </SvgText>
        <SvgText x="120" y="118.5" fontFamily={font.black} fontSize="15" letterSpacing="2.4" textAnchor="middle" fill={c.mark}>
          OFFGRID
        </SvgText>

        {/* Status dot */}
        {active ? <Circle cx="120" cy="40" r="9" fill="url(#led)" /> : null}
        <Circle cx="120" cy="40" r="3" fill={active ? '#FFF6EC' : c.grooveLo} />
      </Svg>
    </Animated.View>
  );
}

/** Mode position indicator: a pill for the current mode, dots for the rest. */
export function PageDots({ count, index }: { count: number; index: number }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ width: i === index ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === index ? p.text : p.textMuted, opacity: i === index ? 1 : 0.6 }} />
      ))}
    </View>
  );
}
