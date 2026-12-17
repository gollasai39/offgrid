import { Stack, useLocalSearchParams } from 'expo-router';
import React from 'react';
import { Text, View } from 'react-native';
import { formatDuration } from '../core/analytics/AnalyticsService';
import { Badge, Body, Card, EmptyState, ModeIcon, Row, Screen } from '../ui/components';
import { dateTime, ENDING_LABEL, SOURCE_LABEL, STATUS_LABEL } from '../ui/format';
import { useOffgrid } from '../ui/OffgridProvider';
import { spacing, type, usePalette } from '../ui/theme';

/** The session records behind a metric, or the full history. */
export default function SessionsScreen() {
  const app = useOffgrid();
  const p = usePalette();
  const { ids, title } = useLocalSearchParams<{ ids?: string; title?: string }>();
  const list = ids ? app.analytics.sessionsByIds(ids.split(',').filter(Boolean)) : app.sessions.history();
  const emergencyBySession = new Map(app.emergency.history().map((e) => [e.sessionId, e]));

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: title ?? 'Session history' }} />
      {list.length === 0 ? (
        <EmptyState icon="time-outline" title="No sessions" body="Sessions you start appear here." />
      ) : (
        <View style={{ gap: spacing.sm }}>
          {list.map((s) => {
            const emergency = emergencyBySession.get(s.id);
            return (
              <Card key={s.id}>
                <Row gap={spacing.md} style={{ alignItems: 'flex-start' }}>
                  <ModeIcon icon={s.modeSnapshot.icon} colour={s.modeSnapshot.colour} size={36} />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Row style={{ justifyContent: 'space-between' }}>
                      <Text style={[type.h3, { color: p.text }]}>{s.modeSnapshot.name}</Text>
                      <Text style={[type.body, { color: p.text, fontVariant: ['tabular-nums'] }]}>
                        {s.durationSeconds !== null ? formatDuration(s.durationSeconds) : 'Running'}
                      </Text>
                    </Row>
                    <Body muted small>
                      {dateTime(s.startedAt)}
                      {s.endedAt ? ` → ${dateTime(s.endedAt)}` : ''}
                    </Body>
                    <Row gap={4} style={{ flexWrap: 'wrap' }}>
                      <Badge label={STATUS_LABEL[s.sessionStatus]} tone={s.sessionStatus === 'FAILED' ? 'danger' : s.sessionStatus === 'EMERGENCY_UNLOCKED' ? 'warning' : 'neutral'} />
                      <Badge label={SOURCE_LABEL[s.activationSource]} tone={s.activationSource === 'SIMULATION' ? 'simulated' : 'neutral'} />
                      {s.endingReason ? <Badge label={ENDING_LABEL[s.endingReason]} /> : null}
                      {s.strict ? <Badge label="Strict" icon="lock-closed" /> : null}
                    </Row>
                    {emergency ? (
                      <Body muted small>
                        Emergency credit used: {emergency.creditsBefore} → {emergency.creditsAfter}
                      </Body>
                    ) : null}
                    {s.failureReason ? <Body small style={{ color: p.danger }}>{s.failureReason}</Body> : null}
                  </View>
                </Row>
              </Card>
            );
          })}
        </View>
      )}
    </Screen>
  );
}
