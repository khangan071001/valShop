import { useMemo } from 'react';
import { useMMKVString } from 'react-native-mmkv';

import { shopDateKey } from '@/services/shopHistory';
import { appStorage } from '@/services/storage';

/**
 * Streak of days the user opened the app THEMSELVES (by shop day: resets at 07:00 Vietnam time).
 * Not based on shop history since the background task also fetches the shop daily → it would over-count.
 */
const KEY = 'streak.days';
const MAX_DAYS = 400;
const DAY_MS = 86_400_000;

function readDays(raw: string | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((d): d is string => typeof d === 'string') : [];
  } catch {
    return [];
  }
}

/** Record that the app was opened today (called when the app comes to the foreground). Writes at most once a day. */
export function recordAppOpen(now = Date.now()): void {
  const today = shopDateKey(now);
  const days = readDays(appStorage.getString(KEY));
  if (days[days.length - 1] === today) return;
  appStorage.set(KEY, JSON.stringify([...days.filter((d) => d !== today), today].slice(-MAX_DAYS)));
}

export interface StreakInfo {
  /** Consecutive days up to today (or yesterday — the streak isn't lost if not opened yet today). */
  current: number;
  best: number;
  totalDays: number;
  openedToday: boolean;
}

export function computeStreak(days: string[], today: string): StreakInfo {
  const sorted = [...new Set(days)].sort();
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of sorted) {
    const t = Date.parse(d);
    run = prev !== null && Math.round((t - prev) / DAY_MS) === 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = t;
  }
  const last = sorted[sorted.length - 1];
  const gap = last ? Math.round((Date.parse(today) - Date.parse(last)) / DAY_MS) : Infinity;
  return { current: gap <= 1 ? run : 0, best, totalDays: sorted.length, openedToday: gap === 0 };
}

export function useStreak(): StreakInfo {
  const [raw] = useMMKVString(KEY, appStorage);
  return useMemo(() => computeStreak(readDays(raw), shopDateKey()), [raw]);
}
