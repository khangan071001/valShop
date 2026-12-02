import { useMemo } from 'react';
import { useMMKVString } from 'react-native-mmkv';

import { shopDateKey } from '@/services/shopHistory';
import { appStorage } from '@/services/storage';

/**
 * Chuỗi ngày người dùng TỰ mở app (theo ngày shop: đổi lúc 07:00 giờ VN).
 * Không dựa vào lịch sử shop vì tác vụ nền cũng tải shop mỗi ngày → sẽ đếm khống.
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

/** Ghi nhận hôm nay đã mở app (gọi khi app hiện lên). Ghi tối đa 1 lần/ngày. */
export function recordAppOpen(now = Date.now()): void {
  const today = shopDateKey(now);
  const days = readDays(appStorage.getString(KEY));
  if (days[days.length - 1] === today) return;
  appStorage.set(KEY, JSON.stringify([...days.filter((d) => d !== today), today].slice(-MAX_DAYS)));
}

export interface StreakInfo {
  /** Số ngày liên tiếp tính tới hôm nay (hoặc hôm qua — chưa mất chuỗi nếu hôm nay chưa mở). */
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
