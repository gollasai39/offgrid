import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { CATEGORY_LABELS, CATEGORY_ORDER, type InstalledApp } from '../../core/apps/catalog';
import { normalizeDomain, SUGGESTED_WEBSITES, validateDomain } from '../../core/domains';
import { appKey, countTargets, type ModeValidationIssue } from '../../core/modes/validation';
import { MODE_COLOURS, MODE_ICONS } from '../../core/templates';
import type { AppSelection, ModeDraft, ModeType } from '../../core/types';
import { IOSAppCatalog } from '../../platform/catalogs';
import { describeError } from '../../core/errors';
import {
  Badge,
  Banner,
  Body,
  Button,
  Card,
  Chip,
  EmptyState,
  IconButton,
  type IconName,
  ModeIcon,
  Row,
  SectionHeader,
  SimulatedBanner,
  SkeletonCard,
  TextField,
  ToggleRow,
} from '../components';
import { useOffgrid } from '../OffgridProvider';
import { radius, spacing, type, usePalette, withAlpha } from '../theme';
import { plural } from '../format';

export interface StepProps {
  draft: ModeDraft;
  setDraft: (d: ModeDraft) => void;
  issues: ModeValidationIssue[];
}

const issueFor = (issues: ModeValidationIssue[], field: ModeValidationIssue['field']) =>
  issues.find((i) => i.field === field && i.severity === 'error')?.message;

// ---------- Step 1: basic information ----------

export function BasicsStep({ draft, setDraft, issues }: StepProps) {
  const p = usePalette();
  return (
    <View>
      <View style={{ alignItems: 'center', marginBottom: spacing.xl }}>
        <ModeIcon icon={draft.icon} colour={draft.colour} size={72} />
      </View>
      <TextField
        label="Mode name"
        value={draft.name}
        onChangeText={(name) => setDraft({ ...draft, name })}
        placeholder="e.g. Deep Work"
        maxLength={40}
        error={draft.name.length > 0 ? issueFor(issues, 'name') : null}
        hint={`${draft.name.length}/40`}
      />
      <TextField
        label="Description (optional)"
        value={draft.description ?? ''}
        onChangeText={(description) => setDraft({ ...draft, description })}
        placeholder="What is this mode for?"
        multiline
        maxLength={200}
        style={{ minHeight: 80, textAlignVertical: 'top' }}
      />
      <Text style={[type.caption, { color: p.textSecondary, marginBottom: spacing.sm }]}>Icon</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginBottom: spacing.lg }}>
        {MODE_ICONS.map((icon) => {
          const selected = draft.icon === icon;
          return (
            <Pressable
              key={icon}
              accessibilityRole="button"
              accessibilityLabel={`Icon ${icon}`}
              accessibilityState={{ selected }}
              onPress={() => setDraft({ ...draft, icon })}
              style={{
                width: 48,
                height: 48,
                borderRadius: radius.md,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? withAlpha(draft.colour, 0.2) : p.surface,
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? draft.colour : p.border,
              }}
            >
              <Ionicons name={icon as IconName} size={22} color={selected ? draft.colour : p.textSecondary} />
            </Pressable>
          );
        })}
      </View>
      <Text style={[type.caption, { color: p.textSecondary, marginBottom: spacing.sm }]}>Colour</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
        {MODE_COLOURS.map((colour) => {
          const selected = draft.colour.toUpperCase() === colour.toUpperCase();
          return (
            <Pressable
              key={colour}
              accessibilityRole="button"
              accessibilityLabel={`Colour ${colour}`}
              accessibilityState={{ selected }}
              onPress={() => setDraft({ ...draft, colour })}
              style={{
                width: 40,
                height: 40,
                borderRadius: 20,
                backgroundColor: colour,
                borderWidth: 3,
                borderColor: selected ? p.text : 'transparent',
              }}
            />
          );
        })}
      </View>
    </View>
  );
}

// ---------- Step 2: mode type ----------

export function TypeStep({ draft, setDraft }: StepProps) {
  const option = (modeType: ModeType, icon: IconName, title: string, body: string) => {
    const selected = draft.modeType === modeType;
    return (
      <TypeOption
        selected={selected}
        icon={icon}
        title={title}
        body={body}
        colour={draft.colour}
        onPress={() => setDraft({ ...draft, modeType, allowAllWebsites: modeType === 'ALLOW' ? draft.allowAllWebsites : false })}
      />
    );
  };
  return (
    <View style={{ gap: spacing.md }}>
      {option('BLOCK', 'ban', 'Block Mode', 'The apps and websites you pick are blocked. Everything else stays available.')}
      {option(
        'ALLOW',
        'checkmark-circle',
        'Allow Mode',
        'Only the apps and websites you pick stay available. Essential system apps, like Phone and Settings, are always allowed.',
      )}
      <Body muted small>
        You can change this later. Switching type keeps your selected apps and websites.
      </Body>
    </View>
  );
}

function TypeOption({ selected, icon, title, body, colour, onPress }: { selected: boolean; icon: IconName; title: string; body: string; colour: string; onPress: () => void }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{
        padding: spacing.lg,
        borderRadius: radius.lg,
        borderWidth: selected ? 2 : 1,
        borderColor: selected ? colour : p.border,
        backgroundColor: selected ? withAlpha(colour, 0.08) : p.surface,
        flexDirection: 'row',
        gap: spacing.md,
      }}
    >
      <Ionicons name={icon} size={26} color={selected ? colour : p.textSecondary} />
      <View style={{ flex: 1 }}>
        <Text style={[type.h3, { color: p.text }]}>{title}</Text>
        <Text style={[type.small, { color: p.textSecondary, marginTop: 4 }]}>{body}</Text>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colour : p.textMuted} />
    </Pressable>
  );
}

// ---------- Step 3: applications ----------

export function AppPickerStep({ draft, setDraft }: StepProps) {
  const app = useOffgrid();
  const p = usePalette();
  const catalog = app.catalog;
  const [apps, setApps] = useState<InstalledApp[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [attempt, setAttempt] = useState(0);
  const max = app.getConfig().maxTargetsPerMode;
  const total = countTargets({ apps: draft.apps, websites: draft.websites, allowAllWebsites: !!draft.allowAllWebsites, modeType: draft.modeType });

  useEffect(() => {
    let live = true;
    setApps(null);
    setError(null);
    catalog
      .listInstalledApps()
      .then((list) => live && setApps(list))
      .catch((e) => live && setError(describeError(e)));
    return () => {
      live = false;
    };
  }, [catalog, attempt]);

  const selected = useMemo(() => new Set(draft.apps.map(appKey)), [draft.apps]);
  const toggle = (a: InstalledApp) => {
    if (a.isEssential) return;
    const sel: AppSelection = { packageName: a.packageName, bundleId: a.bundleId, appToken: a.appToken, applicationName: a.name, category: a.category };
    const k = appKey(sel);
    if (selected.has(k)) setDraft({ ...draft, apps: draft.apps.filter((x) => appKey(x) !== k) });
    else if (total < max) setDraft({ ...draft, apps: [...draft.apps, sel] });
  };
  const removeKey = (k: string) => setDraft({ ...draft, apps: draft.apps.filter((x) => appKey(x) !== k) });

  if (catalog.discoveryMode === 'SYSTEM_PICKER') {
    return <IOSPicker draft={draft} setDraft={setDraft} />;
  }

  const filtered = (apps ?? []).filter((a) => !query || a.name.toLowerCase().includes(query.toLowerCase()) || (a.packageName ?? '').includes(query.toLowerCase()));

  return (
    <View>
      {catalog.isMock ? <SimulatedBanner text="Simulated app list (mock data). In the Android build this list comes from the apps installed on the phone." /> : null}
      <Text style={[type.small, { color: p.textSecondary, marginBottom: spacing.md }]}>
        {draft.modeType === 'BLOCK' ? 'Pick the apps to block.' : 'Pick the apps that stay available.'} {plural(draft.apps.length, 'app')} selected · {total}/{max} targets used
      </Text>

      {draft.apps.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.md }}>
          {draft.apps.map((a) => (
            <Pressable
              key={appKey(a)}
              accessibilityRole="button"
              accessibilityLabel={`Remove ${a.applicationName}`}
              onPress={() => removeKey(appKey(a))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: p.surfaceAlt, borderRadius: radius.pill, paddingLeft: 10, paddingRight: 6, minHeight: 32 }}
            >
              <Text style={[type.small, { color: p.text }]}>{a.applicationName}</Text>
              <Ionicons name="close" size={14} color={p.textSecondary} />
            </Pressable>
          ))}
        </View>
      ) : null}

      <SearchBox value={query} onChange={setQuery} placeholder="Search apps" />

      {error ? (
        <Banner tone="danger" text={`Could not load your apps: ${error}`} action={<Button label="Try again" variant="secondary" onPress={() => setAttempt((x) => x + 1)} />} />
      ) : apps === null ? (
        <View style={{ marginTop: spacing.md }}>
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </View>
      ) : filtered.length === 0 ? (
        <EmptyState icon="apps-outline" title="No apps found" body={query ? `Nothing matches “${query}”.` : 'No launchable apps were found.'} />
      ) : (
        CATEGORY_ORDER.map((cat) => {
          const inCat = filtered.filter((a) => a.category === cat);
          if (!inCat.length) return null;
          return (
            <View key={cat}>
              <SectionHeader title={`${CATEGORY_LABELS[cat]} · ${inCat.length}`} />
              <Card style={{ paddingVertical: 4 }}>
                {inCat.map((a) => (
                  <AppRow key={a.key} app={a} selected={selected.has(a.key)} onPress={() => toggle(a)} disabled={a.isEssential || (!selected.has(a.key) && total >= max)} modeType={draft.modeType} />
                ))}
              </Card>
            </View>
          );
        })
      )}
    </View>
  );
}

function AppRow({ app, selected, onPress, disabled, modeType }: { app: InstalledApp; selected: boolean; onPress: () => void; disabled: boolean; modeType: ModeType }) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected || app.isEssential, disabled }}
      accessibilityLabel={app.isEssential ? `${app.name}, always available` : app.name}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: 10, opacity: disabled && !selected ? 0.5 : pressed ? 0.7 : 1 })}
    >
      {app.iconUri ? (
        <Image source={{ uri: app.iconUri }} style={{ width: 36, height: 36, borderRadius: 9 }} accessibilityIgnoresInvertColors />
      ) : (
        <View style={{ width: 36, height: 36, borderRadius: 9, backgroundColor: p.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[type.h3, { color: p.textSecondary }]}>{app.name.slice(0, 1)}</Text>
        </View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: p.text }]}>{app.name}</Text>
        {app.isEssential ? <Text style={[type.small, { color: p.textMuted }]}>Essential · always available</Text> : null}
      </View>
      <Ionicons
        name={app.isEssential ? 'lock-closed' : selected ? 'checkmark-circle' : 'ellipse-outline'}
        size={24}
        color={app.isEssential ? p.textMuted : selected ? (modeType === 'BLOCK' ? p.danger : p.success) : p.textMuted}
      />
    </Pressable>
  );
}

function IOSPicker({ draft, setDraft }: { draft: ModeDraft; setDraft: (d: ModeDraft) => void }) {
  const app = useOffgrid();
  const [error, setError] = useState<string | null>(null);
  const pick = async () => {
    setError(null);
    try {
      const catalog = app.catalog as IOSAppCatalog;
      const result = await catalog.presentPicker(null);
      if (!result) return;
      setDraft({
        ...draft,
        apps: result.applicationTokens.map((token, i) => ({
          appToken: token,
          applicationName: `App ${i + 1} (chosen in Screen Time)`,
          category: 'OTHER',
        })),
      });
    } catch (e) {
      setError(describeError(e));
    }
  };
  return (
    <View style={{ gap: spacing.md }}>
      <Banner tone="info" text="On iPhone, apps are chosen in Apple’s Screen Time picker. iOS keeps app names private from OFFGRID, so selected apps appear here as numbered entries." />
      {error ? <Banner tone="danger" text={error} /> : null}
      <Button label={draft.apps.length ? `Change apps (${draft.apps.length} selected)` : 'Choose apps'} icon="apps" onPress={pick} />
      {Platform.OS !== 'ios' ? <Body muted small>This picker is only available on iPhone.</Body> : null}
    </View>
  );
}

// ---------- Step 4: websites ----------

export function WebsiteStep({ draft, setDraft }: StepProps) {
  const app = useOffgrid();
  const p = usePalette();
  const [input, setInput] = useState('');
  const [message, setMessage] = useState<{ tone: 'danger' | 'warning'; text: string } | null>(null);
  const [filter, setFilter] = useState('');
  const max = app.getConfig().maxTargetsPerMode;
  const total = countTargets({ apps: draft.apps, websites: draft.websites, allowAllWebsites: !!draft.allowAllWebsites, modeType: draft.modeType });
  const allowAll = draft.modeType === 'ALLOW' && !!draft.allowAllWebsites;

  const add = (raw: string) => {
    const v = validateDomain(raw);
    if (!v.ok) {
      setMessage({ tone: 'danger', text: v.reason });
      return;
    }
    if (draft.websites.map(normalizeDomain).includes(v.domain)) {
      setMessage({ tone: 'warning', text: `${v.domain} is already in this mode.` });
      return;
    }
    if (total >= max) {
      setMessage({ tone: 'danger', text: `This mode already has ${max} apps and websites, the maximum.` });
      return;
    }
    setDraft({ ...draft, websites: [...draft.websites, v.domain] });
    setInput('');
    setMessage(v.domain !== raw.trim().toLowerCase() ? { tone: 'warning', text: `Added as ${v.domain} (covers its subdomains).` } : null);
  };

  const remove = (d: string) => setDraft({ ...draft, websites: draft.websites.filter((w) => w !== d) });
  const shown = draft.websites.filter((w) => !filter || w.includes(filter.toLowerCase()));
  const hasBrowser = draft.apps.some((a) => a.category === 'BROWSERS');

  return (
    <View>
      {draft.modeType === 'ALLOW' ? (
        <Card style={{ marginBottom: spacing.md }}>
          <ToggleRow
            label="Allow all websites"
            description="Restrict apps only and leave every website reachable in your allowed browsers."
            value={allowAll}
            onValueChange={(v) => setDraft({ ...draft, allowAllWebsites: v })}
          />
        </Card>
      ) : null}

      {allowAll ? (
        <Banner tone="info" text="All websites stay available. Websites do not count toward the 50-target limit in this setting." />
      ) : (
        <>
          <Text style={[type.small, { color: p.textSecondary, marginBottom: spacing.md }]}>
            {draft.modeType === 'BLOCK' ? 'Websites to block in every browser.' : 'The only websites that stay available.'} {total}/{max} targets used
          </Text>
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <TextField
                label="Add a website"
                value={input}
                onChangeText={(t) => {
                  setInput(t);
                  setMessage(null);
                }}
                placeholder="instagram.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                returnKeyType="done"
                onSubmitEditing={() => add(input)}
              />
            </View>
            <Button label="Add" onPress={() => add(input)} disabled={!input.trim()} style={{ marginTop: 22 }} />
          </Row>
          {message ? <Banner tone={message.tone} text={message.text} /> : null}

          <Text style={[type.caption, { color: p.textSecondary, marginBottom: spacing.sm }]}>Suggestions</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: spacing.md }}>
            {SUGGESTED_WEBSITES.filter((s) => !draft.websites.includes(s)).map((s) => (
              <Chip key={s} label={s} icon="add" onPress={() => add(s)} />
            ))}
          </View>

          {draft.websites.length > 5 ? <SearchBox value={filter} onChange={setFilter} placeholder="Search added websites" /> : null}

          {draft.websites.length === 0 ? (
            <EmptyState icon="globe-outline" title="No websites yet" body={draft.modeType === 'BLOCK' ? 'Add sites like youtube.com or reddit.com.' : 'Add the sites you need, like wikipedia.org.'} />
          ) : (
            <Card style={{ paddingVertical: 4 }}>
              {shown.map((d) => (
                <Row key={d} style={{ paddingVertical: 8 }}>
                  <Ionicons name="globe-outline" size={18} color={p.textSecondary} />
                  <Text style={[type.body, { color: p.text, flex: 1 }]}>{d}</Text>
                  <IconButton icon="close-circle" label={`Remove ${d}`} onPress={() => remove(d)} />
                </Row>
              ))}
            </Card>
          )}

          {draft.modeType === 'ALLOW' && draft.websites.length > 0 && !hasBrowser ? (
            <Banner
              tone="warning"
              text="Browser selection: add a browser (like Chrome) in the Apps step, or these websites cannot be opened during the session."
            />
          ) : null}
        </>
      )}
    </View>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, backgroundColor: p.surface, borderRadius: radius.md, borderWidth: 1, borderColor: p.border, paddingHorizontal: spacing.md, minHeight: 44, marginBottom: spacing.sm }}>
      <Ionicons name="search" size={18} color={p.textMuted} />
      <TextInput
        accessibilityLabel={placeholder}
        placeholder={placeholder}
        placeholderTextColor={p.textMuted}
        value={value}
        onChangeText={onChange}
        autoCapitalize="none"
        style={[type.body, { flex: 1, color: p.text }]}
      />
    </View>
  );
}

// ---------- Step 5: review / preview ----------

export function RulesPreview({ draft, issues, targetCount, max }: { draft: ModeDraft; issues: ModeValidationIssue[]; targetCount: number; max: number }) {
  const p = usePalette();
  const isBlock = draft.modeType === 'BLOCK';
  const allowAll = draft.modeType === 'ALLOW' && !!draft.allowAllWebsites;
  const over = targetCount > max;
  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <Row gap={spacing.md}>
          <ModeIcon icon={draft.icon} colour={draft.colour} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={[type.h2, { color: p.text }]}>{draft.name || 'Untitled mode'}</Text>
            {draft.description ? <Body muted small>{draft.description}</Body> : null}
          </View>
        </Row>
        <Row style={{ marginTop: spacing.md, flexWrap: 'wrap' }} gap={6}>
          <Badge label={isBlock ? 'Block Mode' : 'Allow Mode'} icon={isBlock ? 'ban' : 'checkmark-circle'} />
          <Badge label={`${targetCount}/${max} targets`} tone={over ? 'danger' : 'neutral'} />
        </Row>
      </Card>

      <Card>
        <Text style={[type.h3, { color: p.text, marginBottom: spacing.sm }]}>What happens when this mode is on</Text>
        {isBlock ? (
          <>
            <Rule icon="close-circle" colour={p.danger} text={draft.apps.length ? `${plural(draft.apps.length, 'app')} blocked` : 'No apps blocked'} />
            <Rule icon="close-circle" colour={p.danger} text={draft.websites.length ? `${plural(draft.websites.length, 'website')} blocked, including subdomains` : 'No websites blocked'} />
            <Rule icon="checkmark-circle" colour={p.success} text="Everything else stays available" />
          </>
        ) : (
          <>
            <Rule icon="checkmark-circle" colour={p.success} text={draft.apps.length ? `${plural(draft.apps.length, 'app')} allowed` : 'No extra apps allowed'} />
            <Rule icon="checkmark-circle" colour={p.success} text={allowAll ? 'All websites allowed' : draft.websites.length ? `${plural(draft.websites.length, 'website')} allowed` : 'No websites allowed'} />
            <Rule icon="checkmark-circle" colour={p.success} text="Essential system apps (Phone, Settings, OFFGRID) always allowed" />
            <Rule icon="close-circle" colour={p.danger} text="Every other app blocked" />
          </>
        )}
      </Card>

      {draft.apps.length > 0 ? (
        <Card>
          <Text style={[type.h3, { color: p.text, marginBottom: spacing.sm }]}>Apps · {draft.apps.length}</Text>
          <Body muted small>
            {draft.apps.map((a) => a.applicationName).join(', ')}
          </Body>
        </Card>
      ) : null}
      {!allowAll && draft.websites.length > 0 ? (
        <Card>
          <Text style={[type.h3, { color: p.text, marginBottom: spacing.sm }]}>Websites · {draft.websites.length}</Text>
          <Body muted small>
            {draft.websites.join(', ')}
          </Body>
        </Card>
      ) : null}

      {issues.map((i) => (
        <Banner key={i.message} tone={i.severity === 'error' ? 'danger' : 'warning'} text={i.message} />
      ))}
    </View>
  );
}

function Rule({ icon, colour, text }: { icon: IconName; colour: string; text: string }) {
  const p = usePalette();
  return (
    <Row style={{ paddingVertical: 4 }}>
      <Ionicons name={icon} size={18} color={colour} />
      <Text style={[type.body, { color: p.text, flex: 1 }]}>{text}</Text>
    </Row>
  );
}
