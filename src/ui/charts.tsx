import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { type DayBucket, formatDuration, type ModeBreakdown } from '../core/analytics/AnalyticsService';
import { radius, spacing, type, usePalette } from './theme';

/** Bar path with 4px rounded top corners, square at the baseline. */
function barPath(x: number, y: number, w: number, h: number, r = 4) {
  if (h <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h} V${y + rr} Q${x},${y} ${x + rr},${y} H${x + w - rr} Q${x + w},${y} ${x + w},${y + rr} V${y + h} Z`;
}

/**
 * Daily focus time. Single series, so no legend; the selected day's value is
 * shown above the chart (tap a bar), and a table view is available.
 */
export function DailyFocusChart({ days, onSelectDay }: { days: DayBucket[]; onSelectDay?: (d: DayBucket) => void }) {
  const p = usePalette();
  const [width, setWidth] = useState(320);
  const [selected, setSelected] = useState<number>(days.length - 1);
  const [table, setTable] = useState(false);
  const height = 140;
  const maxSec = Math.max(3600, ...days.map((d) => d.seconds));
  const gap = 2;
  const bw = Math.max(4, (width - gap * (days.length - 1)) / days.length);
  const sel = days[selected] ?? days[days.length - 1];
  const gridHours = Math.ceil(maxSec / 3600);

  return (
    <View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: spacing.sm }}>
        <Text style={[type.small, { color: p.textSecondary }]}>
          {sel ? `${new Date(sel.date + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })}: ` : ''}
          <Text style={{ color: p.text, fontWeight: '600' }}>{sel ? formatDuration(sel.seconds) : '–'}</Text>
        </Text>
        <Pressable accessibilityRole="button" onPress={() => setTable(!table)} hitSlop={8}>
          <Text style={[type.small, { color: p.chart, fontWeight: '600' }]}>{table ? 'Show chart' : 'Show table'}</Text>
        </Pressable>
      </View>
      {table ? (
        <View accessibilityRole="list">
          {[...days].reverse().map((d) => (
            <View key={d.date} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderColor: p.chartGrid }}>
              <Text style={[type.small, { color: p.textSecondary }]}>{d.date}</Text>
              <Text style={[type.small, { color: p.text, fontVariant: ['tabular-nums'] }]}>{formatDuration(d.seconds)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
          <Svg width={width} height={height} accessibilityLabel="Daily focus time chart">
            {Array.from({ length: gridHours }, (_, i) => {
              const y = height - ((i + 1) * 3600 * height) / maxSec;
              return <Line key={i} x1={0} x2={width} y1={y} y2={y} stroke={p.chartGrid} strokeWidth={1} />;
            })}
            <Line x1={0} x2={width} y1={height - 0.5} y2={height - 0.5} stroke={p.border} strokeWidth={1} />
            {days.map((d, i) => {
              const h = (d.seconds / maxSec) * (height - 4);
              const x = i * (bw + gap);
              return (
                <Path key={d.date} d={barPath(x, height - h, bw, h)} fill={p.chart} opacity={i === selected ? 1 : 0.55} />
              );
            })}
          </Svg>
          {/* Hit targets larger than the bars */}
          <View style={{ position: 'absolute', left: 0, right: 0, top: 0, height, flexDirection: 'row' }}>
            {days.map((d, i) => (
              <Pressable
                key={d.date}
                accessibilityRole="button"
                accessibilityLabel={`${d.date}: ${formatDuration(d.seconds)}`}
                onPress={() => {
                  setSelected(i);
                  onSelectDay?.(d);
                }}
                style={{ flex: 1 }}
              />
            ))}
          </View>
          <View style={{ flexDirection: 'row', marginTop: 4 }}>
            {days.map((d, i) => (
              <Text key={d.date} style={[type.caption, { flex: 1, textAlign: 'center', color: i === selected ? p.text : p.textMuted }]}>
                {d.label}
              </Text>
            ))}
          </View>
          <Text style={[type.caption, { color: p.textMuted, marginTop: 4 }]}>Grid lines every hour</Text>
        </View>
      )}
    </View>
  );
}

/** Focus time per mode: horizontal bars, each directly labelled with its mode name. */
export function ModeBreakdownChart({ modes, onPress }: { modes: ModeBreakdown[]; onPress?: (m: ModeBreakdown) => void }) {
  const p = usePalette();
  const max = Math.max(1, ...modes.map((m) => m.seconds));
  return (
    <View style={{ gap: spacing.md }}>
      {modes.map((m) => (
        <Pressable key={m.modeId} accessibilityRole="button" accessibilityLabel={`${m.name}: ${formatDuration(m.seconds)} in ${m.sessions} sessions`} onPress={() => onPress?.(m)}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={[type.small, { color: p.text, fontWeight: '600' }]}>{m.name}</Text>
            <Text style={[type.small, { color: p.textSecondary, fontVariant: ['tabular-nums'] }]}>
              {formatDuration(m.seconds)} · {m.sessions}
            </Text>
          </View>
          <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: p.chartGrid, overflow: 'hidden' }}>
            <View style={{ width: `${(m.seconds / max) * 100}%`, height: '100%', backgroundColor: m.colour, borderRadius: radius.pill }} />
          </View>
        </Pressable>
      ))}
    </View>
  );
}
