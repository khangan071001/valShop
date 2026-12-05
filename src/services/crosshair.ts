import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { translate } from '@/i18n';
import { mmkvStateStorage } from '@/services/storage';

/** Primary crosshair settings (the "P" section of a VALORANT crosshair code) supported by the app. */
export interface Crosshair {
  /** In-game color index (0 white, 1 green, 4 yellow, 5 cyan, 6 pink, 7 red). */
  color: number;
  outline: boolean;
  dot: boolean;
  /** 0 = inner lines off. */
  innerLength: number;
  innerThickness: number;
  innerOffset: number;
  outer: boolean;
}

/** The game's DEFAULT values — crosshair codes omit keys that are at their default value. */
const GAME_DEFAULT: Crosshair = {
  color: 0,
  outline: true,
  dot: false,
  innerLength: 6,
  innerThickness: 2,
  innerOffset: 3,
  outer: true,
};

/** The app's starting crosshair (compact, easy to see). */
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

/** Crosshair code (Settings › Crosshair › Import profile). Writes every setting explicitly so it doesn't depend on defaults. */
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
 * Parse a VALORANT crosshair code (like "0;P;c;1;h;0;0l;4;…"). Only reads the primary crosshair section (P);
 * missing keys = the game's default values. Custom colors (c;8 + u;HEX) fall back to white and the user is told.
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
  // An empty "0;P" is still a valid code (all defaults); a string with just "0" isn't.
  if (seen === 0 && !parts.includes('P')) return { ok: false };
  return { ok: true, crosshair: ch, customColor };
}

// ---------- Crosshair library (Pro) ----------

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
