import { useMemo } from 'react';

import { readHistory, useShopHistory, type ShopSnapshot } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';

const DAY_MS = 86_400_000;

export interface AppearanceStat {
  /** Times in the daily shop (each account counts once per day). */
  daily: number;
  /** Times in the Night Market. */
  night: number;
  /** First / most recent shop date (YYYY-MM-DD) the skin appeared. */
  first: string;
  last: string;
  /** Appearance date right before `last` (null if only seen on 1 day). */
  prev: string | null;
  /** Number of accounts on the device that have been offered this skin. */
  accounts: number;
  /** On average, how many days between appearances (needs ≥ 2 different days). */
  everyDays: number | null;
}

export interface AppearanceStats {
  bySkin: Map<string, AppearanceStat>;
  /** Number of distinct shop days saved (across all accounts). */
  trackedDays: number;
  /** First day with data. */
  since: string | null;
}

/** Badge for a skin on sale today: first time seen, or back after a long time. Null if not noteworthy. */
export function appearanceBadge(
  stats: AppearanceStats,
  levelUuid: string,
  today: string,
): { kind: 'new' } | { kind: 'return'; days: number } | null {
  const s = stats.bySkin.get(levelUuid);
  // Need enough history for "first time" to mean something (for a fresh install every skin is a first).
  if (!s) return null;
  // Already seen in the Night Market → no longer "first time seen".
  if (!s.prev) return stats.trackedDays >= 7 && s.last === today && s.night === 0 ? { kind: 'new' } : null;
  const days = Math.round((Date.parse(today) - Date.parse(s.prev)) / DAY_MS);
  return days >= 60 ? { kind: 'return', days } : null;
}

/** Pure computation (for tests): each account's shop history (newest first) → stats. */
export function buildAppearanceStats(histories: Record<string, ShopSnapshot[]>): AppearanceStats {
  type Raw = { daily: number; night: number; days: Set<string>; nightDays: Set<string>; accounts: Set<string> };
  const raw = new Map<string, Raw>();
  const allDays = new Set<string>();
  const entry = (levelUuid: string, account: string) => {
    const s = raw.get(levelUuid) ?? { daily: 0, night: 0, days: new Set<string>(), nightDays: new Set<string>(), accounts: new Set<string>() };
    s.accounts.add(account);
    raw.set(levelUuid, s);
    return s;
  };
  for (const [id, history] of Object.entries(histories)) {
    // Old → new, to know whether a Night Market card was already there on a previous day (one Night Market spanning several days = 1 time).
    let prevNight = new Set<string>();
    for (const snap of [...history].reverse()) {
      allDays.add(snap.date);
      for (const o of snap.offers) {
        const s = entry(o.levelUuid, id);
        s.daily++;
        s.days.add(snap.date);
      }
      const night = new Set((snap.nightMarket ?? []).map((o) => o.levelUuid));
      for (const levelUuid of night) {
        const s = entry(levelUuid, id);
        if (!prevNight.has(levelUuid)) s.night++;
        s.nightDays.add(snap.date);
      }
      prevNight = night;
    }
  }

  const bySkin = new Map<string, AppearanceStat>();
  for (const [levelUuid, s] of raw) {
    // First / most recent: includes the Night Market (e.g. "on sale today" when the skin is in the Night Market).
    const seen = [...new Set([...s.days, ...s.nightDays])].sort();
    const first = seen[0];
    const last = seen[seen.length - 1];
    // "How often it returns" / the "back after a long time" badge only consider the daily shop (the multi-day Night Market skews the rhythm);
    // skins only ever seen in the Night Market use the Night Market dates.
    const days = [...(s.days.size > 0 ? s.days : s.nightDays)].sort();
    const everyDays =
      days.length >= 2
        ? Math.round((Date.parse(days[days.length - 1]) - Date.parse(days[0])) / DAY_MS / (days.length - 1))
        : null;
    const prev = days.length >= 2 ? days[days.length - 2] : null;
    bySkin.set(levelUuid, { daily: s.daily, night: s.night, first, last, prev, accounts: s.accounts.size, everyDays });
  }
  const sorted = [...allDays].sort();
  return { bySkin, trackedDays: allDays.size, since: sorted[0] ?? null };
}

let lastStats: { lists: (readonly [string, ShopSnapshot[]])[]; result: AppearanceStats } | null = null;

/** Open tabs computing these stats together: data unchanged (same parsed array) → reuse the previous result. */
function statsForAccounts(ids: string[]): AppearanceStats {
  const lists = ids.map((id) => [id, readHistory(id)] as const);
  const last = lastStats;
  if (
    last &&
    last.lists.length === lists.length &&
    lists.every(([id, list], i) => last.lists[i][0] === id && last.lists[i][1] === list)
  ) {
    return last.result;
  }
  const result = buildAppearanceStats(Object.fromEntries(lists));
  lastStats = { lists, result };
  return result;
}

/**
 * Stats of skins appearing in the daily shop + Night Market, combining the history of ALL accounts on the device.
 * Just observed numbers — Riot's shop is random, so this is not for predictions.
 */
export function useAppearanceStats(): AppearanceStats {
  const accounts = useAuthStore((s) => s.accounts);
  const puuid = useAuthStore((s) => s.puuid);
  // Active account's history changed (shop just loaded) → recompute.
  const active = useShopHistory(puuid);

  return useMemo(() => {
    void active;
    return statsForAccounts(Object.keys(accounts));
  }, [accounts, active]);
}
