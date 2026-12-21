import { type TextStyle, useColorScheme, type ViewStyle } from 'react-native';
import { useOffgridState } from './OffgridProvider';

/**
 * OFFGRID design tokens.
 *
 * Calm, warm and monochrome: one warm grey background, slightly lighter
 * cards, near-black text and controls. Colour is reserved for meaning
 * (errors, warnings) and kept muted even then.
 */
export interface Palette {
  scheme: 'light' | 'dark';
  bg: string;
  surface: string;
  /** Inset / pressed / chip background, a step darker than bg. */
  surfaceAlt: string;
  /** Hairline highlight used for secondary button outlines and dividers. */
  border: string;
  divider: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentText: string;
  disabledBg: string;
  disabledText: string;
  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;
  simulated: string;
  simulatedSoft: string;
  chart: string;
  chartMuted: string;
  chartGrid: string;
  shadow: string;
  backdrop: string;
}

const light: Palette = {
  scheme: 'light',
  bg: '#DAD3D3',
  surface: '#E7E2E1',
  surfaceAlt: '#D0C8C7',
  border: '#F0EBEA',
  divider: '#D3CCCB',
  text: '#242323',
  textSecondary: '#898383',
  textMuted: '#9C9595',
  accent: '#242323',
  accentText: '#FFFFFF',
  disabledBg: '#C4BDBC',
  disabledText: '#8E8786',
  danger: '#9C3D33',
  dangerSoft: '#E5D6D3',
  warning: '#7D6236',
  warningSoft: '#E6DED3',
  success: '#4D6A50',
  successSoft: '#DCE0D9',
  simulated: '#6F6867',
  simulatedSoft: '#E7E2E1',
  chart: '#242323',
  chartMuted: '#B3ABAA',
  chartGrid: '#BDB5B4',
  shadow: 'rgba(84, 70, 68, 0.10)',
  backdrop: 'rgba(36, 35, 35, 0.35)',
};

const dark: Palette = {
  scheme: 'dark',
  bg: '#1D1C1C',
  surface: '#282626',
  surfaceAlt: '#333030',
  border: '#3B3737',
  divider: '#353232',
  text: '#F0EBEA',
  textSecondary: '#A39C9B',
  textMuted: '#857F7E',
  accent: '#F0EBEA',
  accentText: '#1D1C1C',
  disabledBg: '#383434',
  disabledText: '#6F6968',
  danger: '#D98478',
  dangerSoft: '#3A2826',
  warning: '#D2B27A',
  warningSoft: '#352E24',
  success: '#9DBB9F',
  successSoft: '#263028',
  simulated: '#A39C9B',
  simulatedSoft: '#282626',
  chart: '#F0EBEA',
  chartMuted: '#5E5857',
  chartGrid: '#4A4545',
  shadow: 'rgba(0, 0, 0, 0.35)',
  backdrop: 'rgba(0, 0, 0, 0.55)',
};

/** 8px spacing scale (with 4px half-steps for tight inline gaps). */
export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 };
/** Horizontal screen margin, shared by every screen. */
export const SCREEN_MARGIN = 24;
export const radius = { sm: 10, md: 14, lg: 20, xl: 28, sheet: 36, pill: 999 };

/**
 * Nunito, loaded in the root layout. Each weight is its own family so the
 * right face is used on Android, iOS and web alike (fontWeight alone does
 * not pick a weight for custom fonts on Android).
 */
export const font = {
  regular: 'Nunito_400Regular',
  medium: 'Nunito_500Medium',
  semibold: 'Nunito_600SemiBold',
  bold: 'Nunito_700Bold',
  extrabold: 'Nunito_800ExtraBold',
  black: 'Nunito_900Black',
} as const;

const t = (fontFamily: string, fontSize: number, lineHeight: number, letterSpacing = 0): TextStyle => ({ fontFamily, fontSize, lineHeight, letterSpacing });

export const type = {
  /** Main screen headings (34–40). */
  display: t(font.extrabold, 36, 42, -0.8),
  title: t(font.extrabold, 32, 38, -0.6),
  /** Section headings (24–28). */
  h2: t(font.extrabold, 24, 30, -0.4),
  /** Card headings (18–20). */
  h3: t(font.bold, 18, 24, -0.2),
  /** Body (15–17). */
  body: t(font.semibold, 16, 22),
  /** Supporting descriptions (14–16). */
  small: t(font.bold, 14, 20),
  caption: t(font.extrabold, 12, 16, 0.8),
  label: t(font.extrabold, 16, 22),
  /** Navigation labels (15–17). */
  nav: t(font.extrabold, 16, 22, -0.2),
  button: t(font.extrabold, 17, 22, -0.2),
  mono: { ...t(font.extrabold, 52, 60, -1.5), fontVariant: ['tabular-nums' as const] } as TextStyle,
};

/** Almost invisible warm shadow for cards and floating surfaces. */
export function softShadow(p: Palette, strength: 1 | 2 = 1): ViewStyle {
  return { boxShadow: strength === 1 ? `0px 2px 12px ${p.shadow}` : `0px 12px 32px ${p.shadow}` } as ViewStyle;
}

export function usePalette(): Palette {
  const system = useColorScheme();
  const state = useOffgridState();
  const pref = state.app?.db.snapshot.settings.themePreference ?? 'system';
  const scheme = pref === 'system' ? (system === 'dark' ? 'dark' : 'light') : pref;
  return scheme === 'dark' ? dark : light;
}

export function paletteFor(scheme: 'light' | 'dark'): Palette {
  return scheme === 'dark' ? dark : light;
}

/** Text colour that stays readable on a mode colour. */
export function onColour(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.6 ? '#242323' : '#FFFFFF';
}

export function withAlpha(hex: string, alpha: number): string {
  const a = Math.round(Math.max(0, Math.min(1, alpha)) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${hex}${a}`;
}
