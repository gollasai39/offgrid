import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { formatDuration, type Metric, type PeriodComparison } from '../../core/analytics/AnalyticsService';
import { Badge, Body, Button, Card, Chip, EmptyState, Row, Screen, SectionHeader, Title } from '../../ui/components';
import { DailyFocusChart, ModeBreakdownChart } from '../../ui/charts';
import { useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { spacing, type, usePalette } from '../../ui/theme';

const RANGES = [7, 14, 30];

export default function InsightsScreen() {
  const app = useOffgrid();
  const { version } = useOffgridState();
  const p = usePalette();
  const [days, setDays] = useState(14);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const a = useMemo(() => app.analytics.summary({ days }), [app, days, version]);
  const open = (title: string, ids: string[]) => router.push({ pathname: '/sessions', params: { title, ids: ids.join(',') } });
  const hasData = a.totalFocusSeconds.sessionIds.length > 0 || a.sessionsFailed.value > 0;

  return (
    <Screen>
      <Title subtitle="Every number comes from your recorded sessions. Tap one to see them.">Insights</Title>
      {!hasData ? (
        <EmptyState icon="stats-chart" title="No focus sessions yet" body="Finish a session and your focus time appears here." action={<Button label="Start focusing" onPress={() => router.navigate('/focus')} />} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md }}>
            <Stat label="Total focus" value={formatDuration(a.totalFocusSeconds.value)} metric={a.totalFocusSeconds} onOpen={open} />
            <Stat label="Average session" value={formatDuration(a.averageSessionSeconds.value)} metric={a.averageSessionSeconds} onOpen={open} />
            <Stat label="Completed" value={String(a.sessionsCompleted.value)} metric={a.sessionsCompleted} onOpen={open} />
            <Stat label="Cancelled" value={String(a.sessionsCancelled.value)} metric={a.sessionsCancelled} onOpen={open} />
            <Stat label="Longest" value={formatDuration(a.longestSessionSeconds.value)} metric={a.longestSessionSeconds} onOpen={open} />
            <Stat label="Day streak" value={String(a.currentStreakDays)} />
          </View>

          <SectionHeader title="Daily focus" />
          <Card>
            <Row style={{ marginBottom: spacing.md }} gap={6}>
              {RANGES.map((r) => (
                <Chip key={r} label={`${r} days`} selected={days === r} onPress={() => setDays(r)} />
              ))}
            </Row>
            <DailyFocusChart days={a.daily} onSelectDay={(d) => d.sessionIds.length && open(d.date, d.sessionIds)} />
          </Card>

          <SectionHeader title="Comparisons" />
          <View style={{ gap: spacing.md }}>
            <Comparison c={a.weekly} onOpen={open} />
            <Comparison c={a.monthly} onOpen={open} />
          </View>

          {a.byMode.length > 0 ? (
            <>
              <SectionHeader title="By mode (lifetime)" />
              <Card>
                <ModeBreakdownChart modes={a.byMode} onPress={(m) => open(m.name, m.sessionIds)} />
              </Card>
            </>
          ) : null}

          <SectionHeader title="How we count" />
          <Card>
            <Body muted small>
              Focus time adds up sessions that ended normally or by emergency unlock. Completed means ended in the app (manual sessions), at the schedule’s end, or by hardware. Cancelled means an emergency unlock or a scheduled session ended early. Failed starts ({a.sessionsFailed.value}) count as zero. Days use {a.timezone} and the day a session started. Weeks start on Monday.
            </Body>
          </Card>
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value, metric, onOpen }: { label: string; value: string; metric?: Metric; onOpen?: (t: string, ids: string[]) => void }) {
  const p = usePalette();
  const clickable = !!metric && metric.sessionIds.length > 0 && !!onOpen;
  return (
    <Pressable
      accessibilityRole={clickable ? 'button' : 'text'}
      accessibilityLabel={`${label}: ${value}`}
      disabled={!clickable}
      onPress={() => metric && onOpen?.(label, metric.sessionIds)}
      style={({ pressed }) => ({ width: '47%', flexGrow: 1, backgroundColor: p.surface, borderRadius: 18, padding: spacing.lg, borderWidth: 1, borderColor: p.border, opacity: pressed ? 0.8 : 1 })}
    >
      <Text style={[type.caption, { color: p.textMuted }]}>{label}</Text>
      <Text style={[type.h2, { color: p.text, marginTop: 4, fontVariant: ['tabular-nums'] }]}>{value}</Text>
      {metric ? <Text style={[type.caption, { color: p.textMuted, marginTop: 2 }]}>{metric.sessionIds.length} sessions</Text> : null}
    </Pressable>
  );
}

function Comparison({ c, onOpen }: { c: PeriodComparison; onOpen: (t: string, ids: string[]) => void }) {
  const p = usePalette();
  const max = Math.max(1, c.currentSeconds, c.previousSeconds);
  const bar = (label: string, seconds: number, ids: string[], strong: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}: ${formatDuration(seconds)}`} onPress={() => ids.length && onOpen(label, ids)} style={{ marginTop: spacing.sm }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[type.small, { color: p.textSecondary }]}>{label}</Text>
        <Text style={[type.small, { color: p.text, fontVariant: ['tabular-nums'] }]}>{formatDuration(seconds)}</Text>
      </Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: p.chartGrid, marginTop: 4, overflow: 'hidden' }}>
        <View style={{ width: `${(seconds / max) * 100}%`, height: '100%', backgroundColor: p.chart, opacity: strong ? 1 : 0.45, borderRadius: 4 }} />
      </View>
    </Pressable>
  );
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text style={[type.h3, { color: p.text }]}>{c.currentLabel} vs {c.previousLabel.toLowerCase()}</Text>
        {c.changePercent === null ? (
          <Badge label="No earlier data" />
        ) : (
          <Badge label={`${c.changePercent >= 0 ? '+' : ''}${c.changePercent}%`} tone={c.changePercent >= 0 ? 'success' : 'warning'} icon={c.changePercent >= 0 ? 'trending-up' : 'trending-down'} />
        )}
      </Row>
      {bar(c.currentLabel, c.currentSeconds, c.currentSessionIds, true)}
      {bar(c.previousLabel, c.previousSeconds, c.previousSessionIds, false)}
    </Card>
  );
}
