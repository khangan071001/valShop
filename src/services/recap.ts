import type { MatchSummary } from '@/services/matches';
import { readHistory } from '@/services/shopHistory';
import { appStorage, readJSON } from '@/services/storage';
import type { RiotAccount } from '@/store/useAuthStore';

/**
 * Monthly recap — only uses data ALREADY SAVED on the device (shop history of all accounts, app-open streak,
 * match summaries of the active account). No extra API calls.
 */
export interface MonthRecap {
  /** 'YYYY-MM' */
  month: string;
  openedDays: number;
  shopDays: number;
  distinctSkins: number;
  nightMarketDays: number;
  favoritesSeen: string[];
  /** Most expensive skin that appeared in the month's daily shop. */
  priciest: { levelUuid: string; price: number } | null;
  matches: {
    count: number;
    wins: number;
    decided: number;
    kills: number;
    deaths: number;
    topAgent: { id: string; games: number } | null;
    bestMap: { url: string; wins: number; games: number } | null;
    mvps: number;
  };
}

const monthOf = (date: string) => date.slice(0, 7);
const localMonth = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

/**
 * Parsed match summaries of the last read, reused while the set of stored matches is unchanged
 * (availableMonths + buildRecap + every month tap would otherwise re-parse every match).
 */
let matchesCache: { puuid: string; signature: string; list: MatchSummary[] } | null = null;

function readMatches(puuid: string): MatchSummary[] {
  const prefix = `match:${puuid}:`;
  const keys = appStorage.getAllKeys().filter((k) => k.startsWith(prefix));
  const signature = keys.join('|');
  if (matchesCache && matchesCache.puuid === puuid && matchesCache.signature === signature) return matchesCache.list;
  const out: MatchSummary[] = [];
  for (const key of keys) {
    const m = readJSON<MatchSummary>(appStorage, key);
    if (m) out.push(m);
  }
  matchesCache = { puuid, signature, list: out };
  return out;
}

function readOpenedDays(): string[] {
  const days = readJSON<unknown>(appStorage, 'streak.days');
  return Array.isArray(days) ? days.filter((d): d is string => typeof d === 'string') : [];
}

/** Months with data (newest first), at most `limit`. */
export function availableMonths(accounts: RiotAccount[], puuid: string | null, limit = 6): string[] {
  const set = new Set<string>();
  for (const a of accounts) for (const s of readHistory(a.puuid)) set.add(monthOf(s.date));
  for (const d of readOpenedDays()) set.add(monthOf(d));
  if (puuid) for (const m of readMatches(puuid)) set.add(localMonth(m.startedAt));
  return [...set].sort().reverse().slice(0, limit);
}

/**
 * `since` (YYYY-MM-DD, free version): only count data from this date — the free version only shows the last FREE_HISTORY_DAYS days.
 */
export function buildRecap(
  month: string,
  accounts: RiotAccount[],
  puuid: string | null,
  wishlist: string[],
  since?: string,
): MonthRecap {
  const sinceMs = since ? Date.parse(`${since}T00:00:00Z`) : 0;
  const wish = new Set(wishlist);
  const skins = new Set<string>();
  const shopDays = new Set<string>();
  const nightDays = new Set<string>();
  const favs = new Set<string>();
  let priciest: MonthRecap['priciest'] = null;

  for (const a of accounts) {
    for (const snap of readHistory(a.puuid)) {
      if (monthOf(snap.date) !== month || (since && snap.date < since)) continue;
      shopDays.add(snap.date);
      for (const o of snap.offers) {
        skins.add(o.levelUuid);
        if (wish.has(o.levelUuid)) favs.add(o.levelUuid);
        if (!priciest || o.price > priciest.price) priciest = { levelUuid: o.levelUuid, price: o.price };
      }
      if (snap.nightMarket?.length) {
        nightDays.add(snap.date);
        for (const o of snap.nightMarket) {
          skins.add(o.levelUuid);
          if (wish.has(o.levelUuid)) favs.add(o.levelUuid);
        }
      }
    }
  }

  const matches = puuid
    ? readMatches(puuid).filter((m) => localMonth(m.startedAt) === month && m.startedAt >= sinceMs)
    : [];
  const agents = new Map<string, number>();
  const maps = new Map<string, { wins: number; games: number }>();
  let wins = 0;
  let decided = 0;
  let kills = 0;
  let deaths = 0;
  let mvps = 0;
  for (const m of matches) {
    kills += m.kills;
    deaths += m.deaths;
    if (m.placement === 1) mvps++;
    if (m.result === 'win' || m.result === 'loss') decided++;
    if (m.result === 'win') wins++;
    agents.set(m.agentId.toLowerCase(), (agents.get(m.agentId.toLowerCase()) ?? 0) + 1);
    const mp = maps.get(m.mapUrl) ?? { wins: 0, games: 0 };
    mp.games++;
    if (m.result === 'win') mp.wins++;
    maps.set(m.mapUrl, mp);
  }
  const topAgentEntry = [...agents.entries()].sort((a, b) => b[1] - a[1])[0];
  const bestMapEntry = [...maps.entries()].sort((a, b) => b[1].wins - a[1].wins || b[1].games - a[1].games)[0];

  return {
    month,
    openedDays: readOpenedDays().filter((d) => monthOf(d) === month && (!since || d >= since)).length,
    shopDays: shopDays.size,
    distinctSkins: skins.size,
    nightMarketDays: nightDays.size,
    favoritesSeen: [...favs],
    priciest,
    matches: {
      count: matches.length,
      wins,
      decided,
      kills,
      deaths,
      topAgent: topAgentEntry ? { id: topAgentEntry[0], games: topAgentEntry[1] } : null,
      bestMap: bestMapEntry && bestMapEntry[1].wins > 0 ? { url: bestMapEntry[0], ...bestMapEntry[1] } : null,
      mvps,
    },
  };
}
