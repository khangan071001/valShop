import type { TextStyle } from 'react-native';

/** Bảng màu Dark Mode theo phong cách VALORANT. */
export const Colors = {
  background: '#0F1923',
  surface: '#1A2733',
  surfaceAlt: '#223241',
  border: '#2C3D4C',
  accent: '#FF4655',
  accentMuted: '#FF465533',
  /** accentMuted đã trộn sẵn trên nền (không alpha) — dùng cho vùng cần chụp ảnh. */
  accentMutedSolid: '#3F222D',
  text: '#ECE8E1',
  textMuted: '#8B978F',
  textDim: '#5D6B74',
  white: '#FFFFFF',
  owned: '#4CD3A1',
  /** Kết quả trận: thắng / thua / hòa. */
  win: '#4CD3A1',
  loss: '#FF4655',
  draw: '#8B978F',
} as const;

/** Lưới 4pt. */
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
 * Thang chữ dùng chung. Con số (giá, đồng hồ, KDA) dùng chữ số đều nhau (tabular-nums)
 * để không bị "nhảy" chiều rộng khi giá trị thay đổi.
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

/** Thời lượng animation (chỉ transform / opacity). */
export const Motion = {
  fast: 150,
  base: 220,
  slow: 300,
} as const;
