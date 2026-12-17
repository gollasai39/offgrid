import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { describeError } from '../../core/errors';
import type { ModeSort, ModeSummary } from '../../core/modes/ModeService';
import { MODE_TEMPLATES } from '../../core/templates';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Chip,
  EmptyState,
  IconButton,
  ModeIcon,
  Row,
  Screen,
  SectionHeader,
  SimulatedBanner,
  Title,
  useConfirm,
} from '../../ui/components';
import { MODE_TYPE_LABEL, plural, relativeDate } from '../../ui/format';
import { useOffgrid, useOffgridState } from '../../ui/OffgridProvider';
import { radius, spacing, type, usePalette } from '../../ui/theme';

const SORTS: { key: ModeSort; label: string }[] = [
  { key: 'lastUsed', label: 'Recent' },
  { key: 'name', label: 'Name' },
  { key: 'created', label: 'Newest' },
  { key: 'targets', label: 'Most targets' },
];

export default function ModesDashboard() {
  const app = useOffgrid();
  const { version, simulated, startup } = useOffgridState();
  const p = usePalette();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<ModeSort>('lastUsed');
  const [error, setError] = useState<string | null>(null);
  const [confirmNode, confirm] = useConfirm();

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const modes = useMemo(() => app.modes.list({ search, sort }), [app, search, sort, version]);
  const total = app.db.snapshot.modes.length;
  const max = app.getConfig().maxModesPerUser;
  const canCreate = total < max;

  const create = () => {
    if (!canCreate) {
      setError(`You have ${max} modes, the maximum. Delete or reuse one to create another.`);
      return;
    }
    router.push('/mode/editor');
  };

  const duplicate = async (m: ModeSummary) => {
    setError(null);
    try {
      const copy = await app.modes.duplicate(m.mode.id);
      router.push({ pathname: '/mode/[id]', params: { id: copy.id } });
    } catch (e) {
      setError(describeError(e));
    }
  };

  const remove = async (m: ModeSummary) => {
    setError(null);
    if (m.isEnforcing) {
      setError(`${m.mode.name} is running. End the session before deleting it.`);
      return;
    }
    const ok = await confirm({
      title: `Delete ${m.mode.name}?`,
      body:
        m.scheduleCount > 0
          ? `This also deletes ${plural(m.scheduleCount, 'schedule')} that use this mode. Your focus history is kept.`
          : 'Your focus history for this mode is kept.',
      confirmLabel: 'Delete mode',
      destructive: true,
    });
    if (!ok) return;
    try {
      await app.modes.delete(m.mode.id);
    } catch (e) {
      setError(describeError(e));
    }
  };

  return (
    <Screen>
      {confirmNode}
      <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <Title subtitle={`${total} of ${max} modes`}>Modes</Title>
        <Button label="Create" icon="add" onPress={create} disabled={!canCreate} style={{ minHeight: 40 }} />
      </Row>

      {simulated ? <SimulatedBanner text="Development simulator: apps are mock data and nothing is blocked on this device." /> : null}
      {startup?.recovery.message ? <Banner tone="warning" text={startup.recovery.message} /> : null}
      {error ? <Banner tone="danger" text={error} /> : null}

      {total > 0 ? (
        <>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: spacing.sm,
              backgroundColor: p.surface,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: p.border,
              paddingHorizontal: spacing.md,
              minHeight: 44,
            }}
          >
            <Ionicons name="search" size={18} color={p.textMuted} />
            <TextInput
              accessibilityLabel="Search modes"
              placeholder="Search modes"
              placeholderTextColor={p.textMuted}
              value={search}
              onChangeText={setSearch}
              style={[type.body, { flex: 1, color: p.text }]}
            />
            {search ? <IconButton icon="close-circle" label="Clear search" onPress={() => setSearch('')} /> : null}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.md }}>
            {SORTS.map((s) => (
              <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
            ))}
          </ScrollView>
        </>
      ) : null}

      {total === 0 ? (
        <>
          <EmptyState
            icon="layers-outline"
            title="Create your first mode"
            body="A mode is a set of apps and websites to block, or the only ones to allow, while you focus."
            action={<Button label="Create mode" icon="add" onPress={create} />}
          />
          <SectionHeader title="Start from a template" />
          <View style={{ gap: spacing.sm }}>
            {MODE_TEMPLATES.map((t) => (
              <Card key={t.key} onPress={() => router.push({ pathname: '/mode/editor', params: { template: t.key } })} accessibilityLabel={`Use template ${t.name}`}>
                <Row gap={spacing.md}>
                  <ModeIcon icon={t.icon} colour={t.colour} size={40} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.h3, { color: p.text }]}>{t.name}</Text>
                    <Body muted small numberOfLines={2}>
                      {t.description}
                    </Body>
                  </View>
                  <Badge label={MODE_TYPE_LABEL[t.modeType]} />
                </Row>
              </Card>
            ))}
          </View>
        </>
      ) : modes.length === 0 ? (
        <EmptyState icon="search" title="No matches" body={`No modes match “${search}”.`} />
      ) : (
        <View style={{ gap: spacing.md }}>
          {modes.map((m) => (
            <ModeCard key={m.mode.id} m={m} onDuplicate={() => duplicate(m)} onDelete={() => remove(m)} canDuplicate={canCreate} />
          ))}
        </View>
      )}
    </Screen>
  );
}

function ModeCard({ m, onDuplicate, onDelete, canDuplicate }: { m: ModeSummary; onDuplicate: () => void; onDelete: () => void; canDuplicate: boolean }) {
  const p = usePalette();
  const open = () => router.push({ pathname: '/mode/[id]', params: { id: m.mode.id } });
  const edit = () => router.push({ pathname: '/mode/editor', params: { id: m.mode.id } });
  return (
    <Card onPress={open} accessibilityLabel={`${m.mode.name}, ${MODE_TYPE_LABEL[m.mode.modeType]} mode, ${plural(m.appCount, 'app')}, ${plural(m.websiteCount, 'website')}${m.isEnforcing ? ', active now' : ''}`}>
      <Row gap={spacing.md} style={{ alignItems: 'flex-start' }}>
        <ModeIcon icon={m.mode.icon} colour={m.mode.colour} />
        <View style={{ flex: 1, gap: 4 }}>
          <Row style={{ flexWrap: 'wrap' }}>
            <Text style={[type.h3, { color: p.text }]} numberOfLines={1}>
              {m.mode.name}
            </Text>
            {m.isEnforcing ? <Badge label="Active" tone="success" icon="radio-button-on" /> : null}
          </Row>
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            <Badge label={m.mode.modeType === 'BLOCK' ? 'Block' : 'Allow only'} icon={m.mode.modeType === 'BLOCK' ? 'ban' : 'checkmark-circle'} />
            <Badge label={plural(m.appCount, 'app')} icon="apps" />
            <Badge label={m.mode.allowAllWebsites ? 'All websites' : plural(m.websiteCount, 'site')} icon="globe-outline" />
            {m.enabledScheduleCount > 0 ? <Badge label={`${plural(m.enabledScheduleCount, 'schedule')}`} tone="info" icon="calendar" /> : null}
          </Row>
          <Body muted small>
            {relativeDate(m.mode.lastUsedAt)}
          </Body>
        </View>
      </Row>
      <Row style={{ justifyContent: 'flex-end', marginTop: spacing.sm }} gap={0}>
        <IconButton icon="create-outline" label={`Edit ${m.mode.name}`} onPress={edit} />
        {canDuplicate ? <IconButton icon="copy-outline" label={`Duplicate ${m.mode.name}`} onPress={onDuplicate} /> : null}
        <IconButton icon="trash-outline" label={`Delete ${m.mode.name}`} onPress={onDelete} colour={m.isEnforcing ? p.textMuted : p.danger} />
      </Row>
    </Card>
  );
}
