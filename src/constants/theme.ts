import type { TextStyle } from 'react-native';
import { createMMKV } from 'react-native-mmkv';

/** User-selectable accent colors (Pro). The default is VALORANT red. */
export const ACCENTS = [
  { id: 'red', name: 'Đỏ', color: '#FF4655' },
  { id: 'blue', name: 'Xanh dương', color: '#3DA5FF' },
  { id: 'purple', name: 'Tím', color: '#A77BFF' },
  { id: 'gold', name: 'Vàng', color: '#F5B83D' },
  { id: 'pink', name: 'Hồng', color: '#FF5FA2' },
  // Palette inspired by skin lines (colors only — no Riot names, images or logos).
  { id: 'crimson', name: 'Đỏ thẫm', color: '#E0294A' },
  { id: 'teal', name: 'Ngọc', color: '#3FE0C5' },
  { id: 'lime', name: 'Neon', color: '#B6F23E' },
  { id: 'ice', name: 'Băng', color: '#8FD3FF' },
] as const;
export type AccentId = (typeof ACCENTS)[number]['id'];

/** UI preferences (non-sensitive) — separate store, unencrypted, readable as soon as the module loads. */
const prefs = createMMKV({ id: 'valo-prefs' });
const ACCENT_KEY = 'accent';

export function getAccentId(): AccentId {
  const id = prefs.getString(ACCENT_KEY);
  return ACCENTS.some((a) => a.id === id) ? (id as AccentId) : 'red';
}

/** Save the accent color. Applies after reloading the app (styles are created once at startup). */
export function setAccentId(id: AccentId): void {
  if (id === 'red') prefs.remove(ACCENT_KEY);
  else prefs.set(ACCENT_KEY, id);
}

const AMOLED_KEY = 'amoled';
export const getAmoled = () => prefs.getBoolean(AMOLED_KEY) === true;
/** Enable pure black background (AMOLED). Applies after reloading the app. */
export function setAmoled(on: boolean): void {
  if (on) prefs.set(AMOLED_KEY, true);
  else prefs.remove(AMOLED_KEY);
}

const AMOLED = getAmoled();
/** Background and surface layers: VALORANT dark navy by default, or pure black for OLED screens (saves battery). */
const PALETTE = AMOLED
  ? { background: '#000000', surface: '#0D1116', surfaceAlt: '#161C23', border: '#232D38' }
  : { background: '#0F1923', surface: '#1A2733', surfaceAlt: '#223241', border: '#2C3D4C' };
const BACKGROUND = PALETTE.background;
const ACCENT = ACCENTS.find((a) => a.id === getAccentId())?.color ?? '#FF4655';

/** Blend 20% of the accent color onto the background (no alpha). */
function mixOnBackground(hex: string, ratio: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return (
    '#' +
    [0, 1, 2]
      .map((i) => Math.round(ch(hex, i) * ratio + ch(BACKGROUND, i) * (1 - ratio)).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

/** VALORANT-style Dark Mode palette. */
export const Colors = {
  background: BACKGROUND,
  surface: PALETTE.surface,
  surfaceAlt: PALETTE.surfaceAlt,
  border: PALETTE.border,
  accent: ACCENT,
  accentMuted: ACCENT + '33',
  /** accentMuted pre-blended on the background (no alpha) — for areas that get captured as images. */
  accentMutedSolid: mixOnBackground(ACCENT, 0.2),
  text: '#ECE8E1',
  textMuted: '#8B978F',
  textDim: '#5D6B74',
  white: '#FFFFFF',
  owned: '#4CD3A1',
  /** Match result: win / loss / draw. */
  win: '#4CD3A1',
  loss: '#FF4655',
  draw: '#8B978F',
} as const;

/** 4pt grid. */
export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const Radius = {
  sm: 4,
  md: 8,
  lg: 12,
} as const;

/**
 * Shared type scale. Numbers (prices, clocks, KDA) use evenly spaced digits (tabular-nums)
 * so their width doesn't "jump" when the value changes.
 */
export const Type = {
  display: { fontSize: 30, fontWeight: '900', letterSpacing: 2, color: Colors.text },
  title: { fontSize: 20, fontWeight: '900', color: Colors.text },
  subtitle: { fontSize: 16, fontWeight: '800', color: Colors.text },
  body: { fontSize: 15, fontWeight: '500', color: Colors.text },
  caption: { fontSize: 13, fontWeight: '500', color: Colors.textMuted },
  label: { fontSize: 12, fontWeight: '800', letterSpacing: 2, color: Colors.textMuted, textTransform: 'uppercase' },
  number: { fontWeight: '900', fontVariant: ['tabular-nums'], color: Colors.text },
} as const satisfies Record<string, TextStyle>;

/** Animation durations (transform / opacity only). */
export const Motion = {
  fast: 150,
  base: 220,
  slow: 300,
} as const;
