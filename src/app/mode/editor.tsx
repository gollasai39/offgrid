import { router, Stack, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { describeError } from '../../core/errors';
import { validateModeDraft } from '../../core/modes/validation';
import { MODE_TEMPLATES } from '../../core/templates';
import type { ModeDraft } from '../../core/types';
import { Badge, Banner, Body, Button, Card, ModeIcon, Row, Screen } from '../../ui/components';
import { MODE_TYPE_LABEL } from '../../ui/format';
import { useOffgrid } from '../../ui/OffgridProvider';
import { radius, spacing, type, usePalette } from '../../ui/theme';
import { AppPickerStep, BasicsStep, RulesPreview, TypeStep, WebsiteStep } from '../../ui/wizard/steps';

const STEPS = ['Basics', 'Type', 'Apps', 'Websites', 'Review'] as const;
type StepName = (typeof STEPS)[number];

const BLANK: ModeDraft = { name: '', description: '', modeType: 'BLOCK', icon: 'options', colour: '#4F7DF3', apps: [], websites: [] };

export default function ModeEditor() {
  const app = useOffgrid();
  const p = usePalette();
  const params = useLocalSearchParams<{ id?: string; template?: string; step?: string }>();
  const editingId = params.id;
  const [chooseTemplate, setChooseTemplate] = useState(!editingId && !params.template);
  const [draft, setDraft] = useState<ModeDraft>(BLANK);
  const [step, setStep] = useState<number>(Math.max(0, STEPS.indexOf((params.step as StepName) ?? 'Basics')));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState<number | undefined>();

  useEffect(() => {
    (async () => {
      try {
        if (editingId) {
          setDraft(app.modes.toDraft(editingId));
          setVersion(app.modes.get(editingId).mode.version);
        } else if (params.template) {
          const installed = await app.catalog.listInstalledApps().catch(() => []);
          setDraft(app.modes.draftFromTemplate(params.template, app.catalog.discoveryMode === 'NATIVE_LIST' || app.catalog.isMock ? installed : []));
        }
      } catch (e) {
        setError(describeError(e));
      }
    })();
  }, [app, editingId, params.template]);

  const v = useMemo(() => validateModeDraft(draft, app.getConfig()), [draft, app]);
  const locked = !!editingId && app.sessions.current()?.modeId === editingId;
  const max = app.getConfig().maxTargetsPerMode;

  const useTemplate = async (key: string) => {
    const installed = await app.catalog.listInstalledApps().catch(() => []);
    setDraft(app.modes.draftFromTemplate(key, installed));
    setChooseTemplate(false);
    setStep(0);
  };

  const stepValid = (s: number) => {
    if (s === 0) return !!draft.name.trim() && draft.name.trim().length <= 40;
    return true;
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const mode = editingId ? await app.modes.update(editingId, draft, version) : await app.modes.create(draft);
      router.dismissTo({ pathname: '/mode/[id]', params: { id: mode.id } });
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  if (chooseTemplate) {
    return (
      <Screen edges={[]}>
        <Stack.Screen options={{ title: 'New mode' }} />
        <Text style={[type.h2, { color: p.text, marginBottom: spacing.sm }]}>Start from a template</Text>
        <Body muted>Templates fill in suggested apps and websites. You can change everything.</Body>
        <View style={{ gap: spacing.sm, marginTop: spacing.lg }}>
          {MODE_TEMPLATES.map((t) => (
            <Card key={t.key} onPress={() => useTemplate(t.key)} accessibilityLabel={`${t.name} template`}>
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
      </Screen>
    );
  }

  const isLast = step === STEPS.length - 1;
  return (
    <Screen
      edges={['bottom']}
      footer={
        <Row>
          {step > 0 ? <Button label="Back" variant="secondary" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
          {isLast ? (
            <Button label={editingId ? 'Save changes' : 'Create mode'} onPress={save} loading={saving} disabled={!v.ok || locked} style={{ flex: 2 }} />
          ) : (
            <Button label="Next" onPress={() => setStep(step + 1)} disabled={!stepValid(step)} style={{ flex: 2 }} />
          )}
        </Row>
      }
    >
      <Stack.Screen options={{ title: editingId ? 'Edit mode' : 'New mode' }} />
      <StepIndicator step={step} onSelect={(s) => (s < step || stepValid(step) ? setStep(s) : undefined)} />
      {locked ? <Banner tone="warning" text="This mode is running. You can look, but changes can be saved only after the session ends." /> : null}
      {error ? <Banner tone="danger" text={error} /> : null}
      {step === 0 ? <BasicsStep draft={draft} setDraft={setDraft} issues={v.issues} /> : null}
      {step === 1 ? <TypeStep draft={draft} setDraft={setDraft} issues={v.issues} /> : null}
      {step === 2 ? <AppPickerStep draft={draft} setDraft={setDraft} issues={v.issues} /> : null}
      {step === 3 ? <WebsiteStep draft={draft} setDraft={setDraft} issues={v.issues} /> : null}
      {step === 4 ? <RulesPreview draft={draft} issues={v.issues} targetCount={v.targetCount} max={max} /> : null}
    </Screen>
  );
}

function StepIndicator({ step, onSelect }: { step: number; onSelect: (s: number) => void }) {
  const p = usePalette();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', gap: 6, marginBottom: spacing.lg }}>
      {STEPS.map((name, i) => (
        <Pressable
          key={name}
          accessibilityRole="tab"
          accessibilityLabel={`Step ${i + 1} of ${STEPS.length}: ${name}`}
          accessibilityState={{ selected: i === step }}
          onPress={() => onSelect(i)}
          style={{ flex: 1, gap: 6 }}
        >
          <View style={{ height: 4, borderRadius: radius.pill, backgroundColor: i <= step ? p.text : p.border }} />
          <Text style={[type.caption, { color: i === step ? p.text : p.textMuted }]}>{name}</Text>
        </Pressable>
      ))}
    </View>
  );
}
