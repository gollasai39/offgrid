import type { OffgridConfig } from '../config';
import { normalizeDomainList } from '../domains';
import { isEssentialApp } from '../apps/catalog';
import type { AppSelection, ModeDraft } from '../types';

export interface ModeValidationIssue {
  field: 'name' | 'description' | 'modeType' | 'icon' | 'colour' | 'apps' | 'websites' | 'targets';
  message: string;
  severity: 'error' | 'warning';
}

export interface NormalizedDraft {
  name: string;
  description: string;
  modeType: ModeDraft['modeType'];
  icon: string;
  colour: string;
  allowAllWebsites: boolean;
  apps: AppSelection[];
  websites: string[];
  templateKey: string | null;
}

export interface ModeValidationResult {
  ok: boolean;
  issues: ModeValidationIssue[];
  normalized: NormalizedDraft;
  /** Targets that count against the per-mode limit. */
  targetCount: number;
}

export const NAME_MAX = 40;
export const DESCRIPTION_MAX = 200;

export function appKey(a: AppSelection): string {
  return a.packageName || a.bundleId || a.appToken || a.applicationName;
}

/** Count of targets as the 50-target limit sees them. */
export function countTargets(draft: Pick<NormalizedDraft, 'apps' | 'websites' | 'allowAllWebsites' | 'modeType'>): number {
  const websites = draft.modeType === 'ALLOW' && draft.allowAllWebsites ? 0 : draft.websites.length;
  return draft.apps.length + websites;
}

export function validateModeDraft(draft: ModeDraft, config: OffgridConfig): ModeValidationResult {
  const issues: ModeValidationIssue[] = [];
  const name = (draft.name ?? '').trim().replace(/\s+/g, ' ');
  const description = (draft.description ?? '').trim();

  if (!name) issues.push({ field: 'name', message: 'Give your mode a name.', severity: 'error' });
  if (name.length > NAME_MAX) {
    issues.push({ field: 'name', message: `Keep the name under ${NAME_MAX} characters.`, severity: 'error' });
  }
  if (description.length > DESCRIPTION_MAX) {
    issues.push({ field: 'description', message: `Keep the description under ${DESCRIPTION_MAX} characters.`, severity: 'error' });
  }
  if (draft.modeType !== 'BLOCK' && draft.modeType !== 'ALLOW') {
    issues.push({ field: 'modeType', message: 'Choose Block or Allow.', severity: 'error' });
  }
  if (!draft.icon) issues.push({ field: 'icon', message: 'Choose an icon.', severity: 'error' });
  if (!/^#[0-9a-fA-F]{6}$/.test(draft.colour ?? '')) {
    issues.push({ field: 'colour', message: 'Choose a colour.', severity: 'error' });
  }

  // Apps: drop duplicates and essential system apps (they are always allowed).
  const seen = new Set<string>();
  const apps: AppSelection[] = [];
  let essentialDropped = 0;
  for (const a of draft.apps ?? []) {
    if (!a || !(a.packageName || a.bundleId || a.appToken)) continue;
    if (isEssentialApp(a)) {
      essentialDropped++;
      continue;
    }
    const k = appKey(a);
    if (seen.has(k)) continue;
    seen.add(k);
    apps.push({
      packageName: a.packageName ?? null,
      bundleId: a.bundleId ?? null,
      appToken: a.appToken ?? null,
      applicationName: (a.applicationName || k).trim(),
      category: a.category ?? 'OTHER',
    });
  }
  if (essentialDropped > 0) {
    issues.push({
      field: 'apps',
      message: 'Essential system apps (phone, settings, OFFGRID) are always available and were left out.',
      severity: 'warning',
    });
  }

  const allowAllWebsites = draft.modeType === 'ALLOW' && !!draft.allowAllWebsites;
  const { domains, invalid } = normalizeDomainList(draft.websites ?? []);
  for (const i of invalid) {
    issues.push({ field: 'websites', message: `${i.input}: ${i.reason}`, severity: 'error' });
  }

  const normalized: NormalizedDraft = {
    name,
    description,
    modeType: draft.modeType,
    icon: draft.icon,
    colour: (draft.colour ?? '').toUpperCase(),
    allowAllWebsites,
    apps,
    websites: allowAllWebsites ? [] : domains,
    templateKey: draft.templateKey ?? null,
  };
  const targetCount = countTargets(normalized);

  if (targetCount > config.maxTargetsPerMode) {
    issues.push({
      field: 'targets',
      message: `A mode can include up to ${config.maxTargetsPerMode} apps and websites combined. Remove ${
        targetCount - config.maxTargetsPerMode
      } to save.`,
      severity: 'error',
    });
  }
  if (draft.modeType === 'BLOCK' && targetCount === 0) {
    issues.push({ field: 'targets', message: 'Pick at least one app or website to block.', severity: 'error' });
  }
  if (
    draft.modeType === 'ALLOW' &&
    !allowAllWebsites &&
    normalized.websites.length > 0 &&
    !apps.some((a) => a.category === 'BROWSERS')
  ) {
    issues.push({
      field: 'websites',
      message: 'Add a browser to your allowed apps, or these websites cannot be opened during the session.',
      severity: 'warning',
    });
  }
  if (draft.modeType === 'ALLOW' && apps.length === 0) {
    issues.push({
      field: 'apps',
      message: 'Only essential system apps will be available during this mode.',
      severity: 'warning',
    });
  }

  return { ok: !issues.some((i) => i.severity === 'error'), issues, normalized, targetCount };
}
