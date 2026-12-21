import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, Text, View } from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { type DayBucket, formatDuration, type ModeBreakdown } from '../core/analytics/AnalyticsService';
import { font, radius, spacing, type, usePalette } from './theme';

const STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360, 480].map((m) => m * 60);

/** A tidy gridline step so that three steps cover the busiest day. */
export function gridStep(maxSeconds: number): number {
  return STEPS.find((s) => s * 3 >= maxSeconds) ?? Math.ceil(maxSeconds / 3 / 3600) * 3600;
}

function tickLabel(seconds: number) {
  if (seconds === 0) return '0';
  if (seconds % 3600 === 0) return `${seconds / 3600}h`;
  if (seconds > 3600) return `${Math.floor(seconds / 3600)}h${(seconds % 3600) / 60}`;
  return `${seconds / 60}m`;
}

/**
 * Daily offgrid time: monochrome bars, dashed gridlines with time labels on
 * the right and day initials underneath. Tap a bar to read its exact value;
 * a table view is available for screen readers and precise reading.
 */
export function ActivityChart({ days, onSelectDay }: { days: DayBucket[]; onSelectDay?: (d: DayBucket) => void }) {
  const p = usePalette();
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number>(days.length - 1);
  const [table, setTable] = useState(false);
  const grow = useRef(new Animated.Value(0)).current;
  const height = 200;
  const axisW = 40;
  const plotW = Math.max(0, width - axisW);
  const step = gridStep(Math.max(1, ...days.map((d) => d.seconds)));
  const top = step * 3;
  const slot = days.length ? plotW / days.length : 0;
  const barW = Math.max(4, Math.min(28, slot * (days.length > 14 ? 0.6 : 0.52)));
  const sel = days[Math.min(selected, days.length - 1)];
  const sparseLabels = days.length > 14;

  useEffect(() => {
    grow.setValue(0);
    Animated.timing(grow, { toValue: 1, duration: 600, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
    setSelected(days.length - 1);
  }, [days.length, grow]);

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: spacing.lg }}>
        <Text style={[type.small, { color: p.textSecondary }]}>
          {sel ? `${new Date(sel.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })} · ` : ''}
          <Text style={{ color: p.text, fontFamily: font.extrabold }}>{sel ? formatDuration(sel.seconds) : '–'}</Text>
        </Text>
        <Pressable accessibilityRole="button" onPress={() => setTable(!table)} hitSlop={8}>
          <Text style={[type.small, { color: p.text, fontFamily: font.extrabold, textDecorationLine: 'underline' }]}>{table ? 'Chart' : 'Table'}</Text>
        </Pressable>
      </View>
      {table ? (
        <View accessibilityRole="list">
          {[...days].reverse().map((d) => (
            <View key={d.date} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm + 2, borderBottomWidth: 1, borderColor: p.divider }}>
              <Text style={[type.small, { color: p.textSecondary }]}>{new Date(d.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}</Text>
              <Text style={[type.small, { color: p.text, fontVariant: ['tabular-nums'] }]}>{formatDuration(d.seconds)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityLabel="Daily offgrid time chart">
          <View style={{ height }}>
            {width > 0 ? (
              <Svg width={width} height={height} style={{ position: 'absolute' }}>
                {[0, 1, 2, 3].map((i) => {
                  const y = i === 0 ? height - 0.5 : height - (i * step * height) / top + 0.5;
                  return <Line key={i} x1={0} x2={plotW - 4} y1={y} y2={y} stroke={p.chartGrid} strokeWidth={1} strokeDasharray={i === 0 ? undefined : '4 5'} />;
                })}
              </Svg>
            ) : null}
            {[0, 1, 2, 3].map((i) => (
              <Text
                key={i}
                style={[type.caption, { position: 'absolute', right: 0, width: axisW - 6, textAlign: 'right', letterSpacing: 0, fontFamily: font.bold, color: p.textSecondary, top: height - (i * step * height) / top - 8 }]}
              >
                {tickLabel(i * step)}
              </Text>
            ))}
            <View style={{ position: 'absolute', left: 0, top: 0, width: plotW, height, flexDirection: 'row' }}>
              {days.map((d, i) => {
                const h = d.seconds > 0 ? Math.max(4, (d.seconds / top) * height) : 0;
                const on = i === selected;
                return (
                  <Pressable
                    key={d.date}
                    accessibilityRole="button"
                    accessibilityLabel={`${d.date}: ${formatDuration(d.seconds)}`}
                    onPress={() => {
                      setSelected(i);
                      onSelectDay?.(d);
                    }}
                    style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end' }}
                  >
                    <Animated.View
                      style={{
                        width: barW,
                        height: grow.interpolate({ inputRange: [0, 1], outputRange: [0, h] }),
                        borderTopLeftRadius: Math.min(8, barW / 2),
                        borderTopRightRadius: Math.min(8, barW / 2),
                        borderBottomLeftRadius: 2,
                        borderBottomRightRadius: 2,
                        backgroundColor: on ? p.chart : p.chartMuted,
                      }}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ flexDirection: 'row', width: plotW, marginTop: spacing.sm }}>
            {days.map((d, i) => (
              <Text
                key={d.date}
                style={[type.small, { flex: 1, textAlign: 'center', fontFamily: font.extrabold, fontSize: sparseLabels ? 11 : 14, color: i === selected ? p.text : p.textSecondary }]}
              >
                {sparseLabels ? (i % 5 === 0 || i === days.length - 1 ? String(Number(d.date.slice(8))) : '') : d.label}
              </Text>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

/** Focus time per mode: monochrome bars, each labelled with its mode name. */
export function ModeBreakdownChart({ modes, onPress }: { modes: ModeBreakdown[]; onPress?: (m: ModeBreakdown) => void }) {
  const p = usePalette();
  const max = Math.max(1, ...modes.map((m) => m.seconds));
  return (
    <View style={{ gap: spacing.lg }}>
      {modes.map((m) => (
        <Pressable key={m.modeId} accessibilityRole="button" accessibilityLabel={`${m.name}: ${formatDuration(m.seconds)} in ${m.sessions} sessions`} onPress={() => onPress?.(m)}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: m.colour }} />
              <Text numberOfLines={1} style={[type.small, { color: p.text, fontFamily: font.extrabold, flexShrink: 1 }]}>
                {m.name}
              </Text>
            </View>
            <Text style={[type.small, { color: p.textSecondary, fontVariant: ['tabular-nums'] }]}>
              {formatDuration(m.seconds)} · {m.sessions}
            </Text>
          </View>
          <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: p.surfaceAlt, overflow: 'hidden' }}>
            <View style={{ width: `${(m.seconds / max) * 100}%`, height: '100%', backgroundColor: p.chart, borderRadius: radius.pill }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}

// Keep the old name available for any caller that still imports it.
export const DailyFocusChart = ActivityChart;
