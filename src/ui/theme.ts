import { useColorScheme } from 'react-native';
import { useOffgridState } from './OffgridProvider';

export interface Palette {
  scheme: 'light' | 'dark';
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  simulated: string;
  simulatedSoft: string;
  /** Chart series slot 1 (validated categorical blue). */
  chart: string;
  chartGrid: string;
}

const light: Palette = {
  scheme: 'light',
  bg: '#F5F6F8',
  surface: '#FFFFFF',
  surfaceAlt: '#EEF0F4',
  border: '#E2E5EA',
  text: '#0E1116',
  textSecondary: '#4A5160',
  textMuted: '#7B8494',
  accent: '#0E1116',
  accentText: '#FFFFFF',
  danger: '#C62828',
  dangerSoft: '#FDECEC',
  warning: '#8A5A00',
  warningSoft: '#FFF4DB',
  success: '#1B7F3B',
  successSoft: '#E6F5EC',
  simulated: '#6A4CE2',
  simulatedSoft: '#EFEBFF',
  chart: '#257DE0',
  chartGrid: '#E6E8EC',
};

const dark: Palette = {
  scheme: 'dark',
  bg: '#0B0D12',
  surface: '#151820',
  surfaceAlt: '#1D212B',
  border: '#262B36',
  text: '#F2F4F7',
  textSecondary: '#B4BAC6',
  textMuted: '#808898',
  accent: '#F2F4F7',
  accentText: '#0B0D12',
  danger: '#FF6B6B',
  dangerSoft: '#3A1D20',
  warning: '#F2C14E',
  warningSoft: '#352A12',
  success: '#4ADE80',
  successSoft: '#14301F',
  simulated: '#9887EF',
  simulatedSoft: '#251F45',
  chart: '#338CED',
  chartGrid: '#252A34',
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };
export const radius = { sm: 8, md: 12, lg: 18, xl: 24, pill: 999 };
export const type = {
  title: { fontSize: 28, fontWeight: '700' as const, letterSpacing: -0.5 },
  h2: { fontSize: 20, fontWeight: '700' as const, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  small: { fontSize: 13, fontWeight: '400' as const },
  caption: { fontSize: 12, fontWeight: '500' as const, letterSpacing: 0.3 },
  mono: { fontSize: 56, fontWeight: '200' as const, fontVariant: ['tabular-nums' as const] },
};

export function usePalette(): Palette {
  const system = useColorScheme();
  const state = useOffgridState();
  const pref = state.app?.db.snapshot.settings.themePreference ?? 'system';
  const scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  return scheme === 'dark' ? dark : light;
}

/** Text colour that stays readable on a mode colour. */
export function onColour(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.6 ? '#0E1116' : '#FFFFFF';
}

export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}
