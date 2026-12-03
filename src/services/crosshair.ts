import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { translate } from '@/i18n';
import { mmkvStateStorage } from '@/services/storage';

/** Thông số tâm ngắm chính (phần "P" trong mã crosshair của VALORANT) mà app hỗ trợ. */
export interface Crosshair {
  /** Chỉ số màu trong game (0 trắng, 1 xanh lá, 4 vàng, 5 xanh ngọc, 6 hồng, 7 đỏ). */
  color: number;
  outline: boolean;
  dot: boolean;
  /** 0 = tắt vạch trong. */
  innerLength: number;
  innerThickness: number;
  innerOffset: number;
  outer: boolean;
}

/** Giá trị MẶC ĐỊNH của game — mã crosshair bỏ qua các khóa đang ở giá trị mặc định. */
const GAME_DEFAULT: Crosshair = {
  color: 0,
  outline: true,
  dot: false,
  innerLength: 6,
  innerThickness: 2,
  innerOffset: 3,
  outer: true,
};

/** Tâm ngắm khởi đầu của app (gọn, dễ nhìn). */
export const APP_DEFAULT: Crosshair = {
  color: 1,
  outline: true,
  dot: false,
  innerLength: 4,
  innerThickness: 2,
  innerOffset: 2,
  outer: false,
};

const SUPPORTED_COLORS = new Set([0, 1, 2, 3, 4, 5, 6, 7]);

/** Mã crosshair (Cài đặt › Tâm ngắm › Nhập hồ sơ). Ghi rõ mọi thông số để không phụ thuộc giá trị mặc định. */
export function buildCrosshairCode(ch: Crosshair): string {
  return [
    '0;P',
    `c;${ch.color}`,
    `h;${ch.outline ? 1 : 0}`,
    't;1',
    'o;0.5',
    `d;${ch.dot ? 1 : 0}`,
    'z;2',
    'a;1',
    'f;0',
    `0b;${ch.innerLength > 0 ? 1 : 0}`,
    `0t;${ch.innerThickness}`,
    `0l;${Math.max(ch.innerLength, 1)}`,
    `0o;${ch.innerOffset}`,
    '0a;1',
    '0m;0',
    '0f;0',
    `1b;${ch.outer ? 1 : 0}`,
    '1t;2',
    '1l;2',
    '1o;10',
    '1a;0.35',
    '1m;0',
    '1f;0',
  ].join(';');
}

export type ParseResult = { ok: true; crosshair: Crosshair; customColor: boolean } | { ok: false };

/**
 * Đọc mã crosshair của VALORANT (dạng "0;P;c;1;h;0;0l;4;…"). Chỉ đọc phần tâm ngắm chính (P);
 * khóa vắng mặt = giá trị mặc định của game. Màu tùy chỉnh (c;8 + u;HEX) quy về trắng và báo cho người dùng.
 */
export function parseCrosshairCode(input: string): ParseResult {
  const parts = input.trim().replace(/\s+/g, '').split(';').filter(Boolean);
  if (parts[0] !== '0') return { ok: false };
  const ch: Crosshair = { ...GAME_DEFAULT };
  let section = 'P';
  let seen = 0;
  let customColor = false;
  let innerOn = true;
  for (let i = 1; i < parts.length; ) {
    const key = parts[i]!;
    if (key === 'P' || key === 'A' || key === 'S') {
      section = key;
      i++;
      continue;
    }
    const raw = parts[i + 1];
    i += 2;
    if (section !== 'P' || raw === undefined) continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    seen++;
    switch (key) {
      case 'c':
        if (SUPPORTED_COLORS.has(n)) ch.color = n;
        else {
          ch.color = 0;
          customColor = true;
        }
        break;
      case 'h':
        ch.outline = n === 1;
        break;
      case 'd':
        ch.dot = n === 1;
        break;
      case '0b':
        innerOn = n === 1;
        break;
      case '0t':
        ch.innerThickness = Math.min(10, Math.max(1, Math.round(n)));
        break;
      case '0l':
        ch.innerLength = Math.min(20, Math.max(0, Math.round(n)));
        break;
      case '0o':
        ch.innerOffset = Math.min(20, Math.max(0, Math.round(n)));
        break;
      case '1b':
        ch.outer = n === 1;
        break;
    }
  }
  if (!innerOn) ch.innerLength = 0;
  // "0;P" trống vẫn là mã hợp lệ (toàn mặc định); chuỗi chỉ có "0" thì không.
  if (seen === 0 && !parts.includes('P')) return { ok: false };
  return { ok: true, crosshair: ch, customColor };
}

// ---------- Thư viện tâm ngắm (Pro) ----------

export interface SavedCrosshair {
  id: string;
  name: string;
  crosshair: Crosshair;
}

export const MAX_SAVED = 20;

interface LibraryState {
  items: SavedCrosshair[];
  save: (name: string, crosshair: Crosshair) => boolean;
  remove: (id: string) => void;
}

export const useCrosshairLibrary = create<LibraryState>()(
  persist(
    (set, get) => ({
      items: [],
      save: (name, crosshair) => {
        const { items } = get();
        if (items.length >= MAX_SAVED) return false;
        set({ items: [{ id: `${Date.now().toString(36)}${items.length}`, name: name.trim() || translate('Tâm ngắm'), crosshair }, ...items] });
        return true;
      },
      remove: (id) => set((s) => ({ items: s.items.filter((x) => x.id !== id) })),
    }),
    {
      name: 'crosshairs',
      version: 1,
      storage: createJSONStorage(() => mmkvStateStorage),
      partialize: (s) => ({ items: s.items }),
    },
  ),
);
