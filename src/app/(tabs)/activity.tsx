import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatDuration, type Metric, type PeriodComparison } from '../../core/analytics/AnalyticsService';
import { ActivityChart, ModeBreakdownChart } from '../../ui/charts';
import { Badge, Button, Card, FadeIn, Overline, Row, Screen, SectionHeader } from '../../ui/components';
import { plural } from '../../ui/format';
import { useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { font, radius, softShadow, spacing, type, usePalette } from '../../ui/theme';

const RANGES = [
  { days: 7, title: 'Weekly Activity', overline: 'Last 7 days' },
  { days: 14, title: 'Two-week Activity', overline: 'Last 14 days' },
  { days: 30, title: 'Monthly Activity', overline: 'Last 30 days' },
] as const;

export default function ActivityScreen() {
  const app = useOffgrid();
  const { version } = useOffgridState();
  const p = usePalette();
  const [rangeIdx, setRangeIdx] = useState(0);
  const [menu, setMenu] = useState(false);
  const range = RANGES[rangeIdx];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const a = useMemo(() => app.analytics.summary({ days: range.days }), [app, range.days, version]);
  const open = (title: string, ids: string[]) => router.push({ pathname: '/sessions', params: { title, ids: ids.join(',') } });
  const hasData = a.totalFocusSeconds.sessionIds.length > 0 || a.sessionsFailed.value > 0;
  const rangeSeconds = a.daily.reduce((t, d) => t + d.seconds, 0);
  const rangeIds = a.daily.flatMap((d) => d.sessionIds);
  const average = Math.round(rangeSeconds / Math.max(1, a.daily.length));

  return (
    <Screen>
      {/* Heading with range dropdown */}
      <View style={{ alignItems: 'center', zIndex: 2 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${range.title}. Change range`}
          onPress={() => setMenu(!menu)}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.6 : 1 })}
        >
          <Text accessibilityRole="header" style={[type.title, { color: p.text }]}>
            {range.title}
          </Text>
          <Ionicons name={menu ? 'chevron-up' : 'chevron-down'} size={20} color={p.text} style={{ marginTop: 4 }} />
        </Pressable>
        {menu ? (
          <FadeIn style={{ position: 'absolute', top: 48, backgroundColor: p.surface, borderRadius: radius.lg, paddingVertical: spacing.sm, minWidth: 220, ...softShadow(p, 2) }}>
            {RANGES.map((r, i) => (
              <Pressable
                key={r.days}
                accessibilityRole="menuitem"
                accessibilityState={{ selected: i === rangeIdx }}
                onPress={() => {
                  setRangeIdx(i);
                  setMenu(false);
                }}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xl - 4, paddingVertical: spacing.md, opacity: pressed ? 0.6 : 1 })}
              >
                <Text style={[type.body, { fontFamily: font.extrabold, color: i === rangeIdx ? p.text : p.textSecondary }]}>{r.overline}</Text>
                {i === rangeIdx ? <Ionicons name="checkmark" size={18} color={p.text} /> : null}
              </Pressable>
            ))}
          </FadeIn>
        ) : null}
      </View>

      {!hasData ? (
        <FadeIn style={{ alignItems: 'center', marginTop: spacing.xxxl, paddingHorizontal: spacing.md }}>
          <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: p.surface, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xl, ...softShadow(p) }}>
            <Ionicons name="bar-chart-outline" size={28} color={p.text} />
          </View>
          <Text style={[type.h2, { color: p.text, textAlign: 'center' }]}>No activity yet</Text>
          <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary, textAlign: 'center', marginTop: spacing.sm, lineHeight: 23 }]}>
            Your chart appears after your first finished session. Every number here comes from sessions you actually complete, so there's nothing to show until then.
          </Text>
          <Button label="Go offgrid" onPress={() => router.navigate('/')} style={{ alignSelf: 'stretch', marginTop: spacing.xxl }} />
        </FadeIn>
      ) : (
        <>
          <Overline style={{ marginTop: spacing.xl }}>{range.overline}</Overline>
          <Pressable accessibilityRole="button" onPress={() => rangeIds.length && open(range.overline, rangeIds)} style={{ marginTop: spacing.md, marginBottom: spacing.xl }}>
            <Text style={[type.body, { fontFamily: font.bold, color: p.textSecondary }]}>Average offgrid time</Text>
            <Text style={[type.display, { color: p.text, marginTop: 2, fontVariant: ['tabular-nums'] }]}>
              {formatDuration(average)}
              <Text style={[type.body, { fontFamily: font.extrabold, color: p.textSecondary }]}> / day</Text>
            </Text>
          </Pressable>

          <ActivityChart days={a.daily} onSelectDay={(d) => d.sessionIds.length && open(d.date, d.sessionIds)} />

          <SectionHeader title="All time" />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            <Stat label="Total offgrid" value={formatDuration(a.totalFocusSeconds.value)} metric={a.totalFocusSeconds} onOpen={open} />
            <Stat label="Average session" value={formatDuration(a.averageSessionSeconds.value)} metric={a.averageSessionSeconds} onOpen={open} />
            <Stat label="Completed" value={String(a.sessionsCompleted.value)} metric={a.sessionsCompleted} onOpen={open} />
            <Stat label="Cancelled" value={String(a.sessionsCancelled.value)} metric={a.sessionsCancelled} onOpen={open} />
            <Stat label="Longest" value={formatDuration(a.longestSessionSeconds.value)} metric={a.longestSessionSeconds} onOpen={open} />
            <Stat label="Day streak" value={String(a.currentStreakDays)} />
          </View>

          <SectionHeader title="Comparisons" />
          <View style={{ gap: spacing.md }}>
            <Comparison c={a.weekly} onOpen={open} />
            <Comparison c={a.monthly} onOpen={open} />
          </View>

          {a.byMode.length > 0 ? (
            <>
              <SectionHeader title="By mode" />
              <Card>
                <ModeBreakdownChart modes={a.byMode} onPress={(m) => open(m.name, m.sessionIds)} />
              </Card>
            </>
          ) : null}

          <SectionHeader title="How we count" />
          <Text style={[type.small, { color: p.textSecondary }]}>
            Offgrid time adds up sessions that ended normally or by emergency unlock. Completed means ended in the app (manual sessions), at the schedule’s end, or by hardware. Cancelled means an emergency unlock or a scheduled session ended early. Failed starts ({a.sessionsFailed.value}) count as zero. Days use {a.timezone} and the day a session started. Weeks start on Monday. Tap any number to see its sessions.
          </Text>
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value, metric, onOpen }: { label: string; value: string; metric?: Metric; onOpen?: (t: string, ids: string[]) => void }) {
  const p = usePalette();
  const clickable = !!metric && metric.sessionIds.length > 0 && !!onOpen;
  return (
    <Card
      onPress={clickable ? () => metric && onOpen?.(label, metric.sessionIds) : undefined}
      accessibilityLabel={`${label}: ${value}`}
      style={{ width: '47%', flexGrow: 1, padding: spacing.lg + 2 }}
    >
      <Text style={[type.small, { color: p.textSecondary }]}>{label}</Text>
      <Text style={[type.h2, { color: p.text, marginTop: 4, fontVariant: ['tabular-nums'] }]}>{value}</Text>
      {metric ? <Text style={[type.small, { fontSize: 12, color: p.textSecondary, marginTop: 2 }]}>{plural(metric.sessionIds.length, 'session')}</Text> : null}
    </Card>
  );
}

function Comparison({ c, onOpen }: { c: PeriodComparison; onOpen: (t: string, ids: string[]) => void }) {
  const p = usePalette();
  const max = Math.max(1, c.currentSeconds, c.previousSeconds);
  const bar = (label: string, seconds: number, ids: string[], strong: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${formatDuration(seconds)}`} onPress={() => ids.length && onOpen(label, ids)} style={{ marginTop: spacing.md }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[type.small, { color: p.textSecondary }]}>{label}</Text>
        <Text style={[type.small, { color: p.text, fontVariant: ['tabular-nums'] }]}>{formatDuration(seconds)}</Text>
      </Row>
      <View style={{ height: 10, borderRadius: radius.pill, backgroundColor: p.surfaceAlt, marginTop: 6, overflow: 'hidden' }}>
        <View style={{ width: `${(seconds / max) * 100}%`, height: '100%', backgroundColor: strong ? p.chart : p.chartMuted, borderRadius: radius.pill }} />
      </View>
    </Pressable>
  );
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[type.h3, { color: p.text }]}>
          {c.currentLabel} vs {c.previousLabel.toLowerCase()}
        </Text>
        {c.changePercent === null ? (
          <Badge label="No earlier data" />
        ) : (
          <Badge label={`${c.changePercent >= 0 ? '+' : ''}${c.changePercent}%`} tone="info" icon={c.changePercent >= 0 ? 'trending-up' : 'trending-down'} />
        )}
      </Row>
      {bar(c.currentLabel, c.currentSeconds, c.currentSessionIds, true)}
      {bar(c.previousLabel, c.previousSeconds, c.previousSessionIds, false)}
    </Card>
  );
}
