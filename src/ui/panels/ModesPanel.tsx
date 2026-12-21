import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import React, { useMemo, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { describeError } from '../../core/errors';
import type { ModeSort, ModeSummary } from '../../core/modes/ModeService';
import { MODE_TEMPLATES } from '../../core/templates';
import { Badge, Banner, Card, Chip, EmptyState, FadeIn, IconButton, ModeIcon, PressableScale, Row, SearchField, SectionHeader, useConfirm } from '../components';
import { MODE_TYPE_LABEL, plural, relativeDate } from '../format';
import { useOffgrid, useOffgridState } from '../OffgridProvider';
import { font, SCREEN_MARGIN, spacing, type, usePalette } from '../theme';

const SORTS: { key: ModeSort; label: string }[] = [
  { key: 'lastUsed', label: 'Recent' },
  { key: 'name', label: 'Name' },
  { key: 'created', label: 'Newest' },
  { key: 'targets', label: 'Most targets' },
];

/** All saved modes: search, sort, open, edit, duplicate, delete, create. */
export function ModesPanel() {
  const app = useOffgrid();
  const { version, simulated } = useOffgridState();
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
    <View>
      {confirmNode}
      {error ? <Banner tone="danger" text={error} /> : null}

      {total === 0 ? (
        <>
          <EmptyState icon="layers-outline" title="Create your first mode" body="A mode is a set of apps and websites to block, or the only ones to allow, while you're offgrid." />
          <SectionHeader title="Start from a template" />
          <View style={{ gap: spacing.md }}>
            {MODE_TEMPLATES.map((t) => (
              <Card key={t.key} onPress={() => router.push({ pathname: '/mode/editor', params: { template: t.key } })} accessibilityLabel={`Use template ${t.name}`}>
                <Row gap={spacing.lg}>
                  <ModeIcon icon={t.icon} colour={t.colour} size={44} />
                  <View style={{ flex: 1 }}>
                    <Text style={[type.h3, { color: p.text }]}>{t.name}</Text>
                    <Text numberOfLines={2} style={[type.small, { color: p.textSecondary, marginTop: 2 }]}>
                      {t.description}
                    </Text>
                  </View>
                  <Badge label={MODE_TYPE_LABEL[t.modeType]} />
                </Row>
              </Card>
            ))}
          </View>
        </>
      ) : (
        <>
          <SearchField value={search} onChange={setSearch} placeholder="Search modes" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -SCREEN_MARGIN }} contentContainerStyle={{ gap: spacing.sm, paddingVertical: spacing.lg, paddingHorizontal: SCREEN_MARGIN }}>
            {SORTS.map((s) => (
              <Chip key={s.key} label={s.label} selected={sort === s.key} onPress={() => setSort(s.key)} />
            ))}
          </ScrollView>
          <Text style={[type.small, { color: p.textSecondary, marginBottom: spacing.md }]}>
            {total} of {max} modes{simulated ? ' · simulated app list' : ''}
          </Text>
          {modes.length === 0 ? (
            <EmptyState icon="search" title="No matches" body={`No modes match “${search}”.`} />
          ) : (
            <View style={{ gap: spacing.md }}>
              {modes.map((m, i) => (
                <FadeIn key={m.mode.id} delay={i * 40}>
                  <ModeCard m={m} onDuplicate={() => duplicate(m)} onDelete={() => remove(m)} canDuplicate={canCreate} />
                </FadeIn>
              ))}
            </View>
          )}
        </>
      )}

      {canCreate ? (
        <View style={{ alignItems: 'center', marginTop: spacing.xxl, gap: spacing.md }}>
          <Text style={[type.body, { fontFamily: font.extrabold, color: p.textSecondary }]}>Create new mode</Text>
          <PressableScale
            accessibilityRole="button"
            accessibilityLabel="Create new mode"
            onPress={create}
            style={{ width: 68, height: 68, borderRadius: 34, borderWidth: 1.5, borderColor: p.border, alignItems: 'center', justifyContent: 'center', backgroundColor: p.bg }}
          >
            <Ionicons name="add" size={30} color={p.text} />
          </PressableScale>
        </View>
      ) : (
        <Text style={[type.small, { color: p.textSecondary, textAlign: 'center', marginTop: spacing.xl }]}>You have {max} modes, the maximum.</Text>
      )}
    </View>
  );
}

function ModeCard({ m, onDuplicate, onDelete, canDuplicate }: { m: ModeSummary; onDuplicate: () => void; onDelete: () => void; canDuplicate: boolean }) {
  const p = usePalette();
  const open = () => router.push({ pathname: '/mode/[id]', params: { id: m.mode.id } });
  const edit = () => router.push({ pathname: '/mode/editor', params: { id: m.mode.id } });
  return (
    <Card
      onPress={open}
      accessibilityLabel={`${m.mode.name}, ${MODE_TYPE_LABEL[m.mode.modeType]} mode, ${plural(m.appCount, 'app')}, ${plural(m.websiteCount, 'website')}${m.isEnforcing ? ', active now' : ''}`}
    >
      <Row gap={spacing.lg} style={{ alignItems: 'flex-start' }}>
        <ModeIcon icon={m.mode.icon} colour={m.mode.colour} size={48} />
        <View style={{ flex: 1, gap: 6 }}>
          <Row style={{ flexWrap: 'wrap' }}>
            <Text style={[type.h3, { fontFamily: font.extrabold, color: p.text }]} numberOfLines={1}>
              {m.mode.name}
            </Text>
            {m.isEnforcing ? <Badge label="Active" tone="info" icon="radio-button-on" /> : null}
          </Row>
          <Text style={[type.small, { color: p.textSecondary }]}>
            {m.mode.modeType === 'BLOCK' ? 'Blocks' : 'Allows only'} {plural(m.appCount, 'app')} · {m.mode.allowAllWebsites ? 'all websites' : plural(m.websiteCount, 'site')}
          </Text>
          <Row style={{ flexWrap: 'wrap' }} gap={6}>
            {m.enabledScheduleCount > 0 ? <Badge label={plural(m.enabledScheduleCount, 'schedule')} icon="calendar-outline" /> : null}
            <Badge label={relativeDate(m.mode.lastUsedAt)} icon="time-outline" />
          </Row>
        </View>
      </Row>
      <Row style={{ justifyContent: 'flex-end', marginTop: spacing.sm, marginBottom: -spacing.sm, marginRight: -spacing.sm }} gap={0}>
        <IconButton icon="create-outline" label={`Edit ${m.mode.name}`} onPress={edit} colour={p.text} />
        {canDuplicate ? <IconButton icon="copy-outline" label={`Duplicate ${m.mode.name}`} onPress={onDuplicate} colour={p.text} /> : null}
        <IconButton icon="trash-outline" label={`Delete ${m.mode.name}`} onPress={onDelete} colour={m.isEnforcing ? p.textMuted : p.danger} />
      </Row>
    </Card>
  );
}
