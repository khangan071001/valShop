import { useQuery } from '@tanstack/react-query';
import { useMMKVString } from 'react-native-mmkv';

import { appStorage, readJSON, writeJSON } from '@/services/storage';

/**
 * "Riot announces the Night Market" news from the official playvalorant.com news page.
 *
 * Riot's API doesn't announce Night Market dates in advance → the app reads the public news page (article data is embedded in the page,
 * no sign-in needed), looks for posts mentioning Night Market and tries to get the open / close dates from the title + description.
 * This is NOT an official API: if Riot changes the page, detection simply stops working (no error, no crash).
 */

export const NEWS_URL = 'https://playvalorant.com/en-us/news/';
const SITE = 'https://playvalorant.com';
const STORE_KEY = 'nightMarket.news';
const DAY_MS = 86_400_000;
/** Posts older than this are no longer considered an announcement for the upcoming event. */
const MAX_AGE_MS = 45 * DAY_MS;
/** Read the news page at most every 12 hours (~500 KB each time). */
export const NEWS_REFRESH_MS = 12 * 60 * 60 * 1000;

export interface NewsArticle {
  title: string;
  description: string;
  publishedAt: number;
  url: string | null;
}

export interface NightMarketAnnouncement {
  title: string;
  url: string | null;
  publishedAt: number;
  /** Unix ms (00:00 UTC of the open / close day) — null if the post has no date. */
  startsAt: number | null;
  endsAt: number | null;
}

interface StoredNews {
  checkedAt: number;
  announcement: NightMarketAnnouncement | null;
}

/**
 * The article link comes from network data and is opened with Linking.openURL → only allow https links on
 * Riot's own domains (http is upgraded); anything else (other domains, intent:, market:…) is dropped.
 */
export function safeNewsUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.startsWith('/') ? SITE + raw : raw);
    if (u.protocol === 'http:') u.protocol = 'https:';
    if (u.protocol !== 'https:' || !/(^|\.)(playvalorant|riotgames)\.com$/i.test(u.hostname)) return null;
    return u.toString();
  } catch {
    return null;
  }
}

// ---------- Read the news page ----------

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Get the list of posts from the news page HTML (JSON data embedded in the __NEXT_DATA__ tag). Returns [] if it can't be read. */
export function parseNewsHtml(html: string): NewsArticle[] {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) return [];
  let data: unknown;
  try {
    data = JSON.parse(m[1]);
  } catch {
    return [];
  }
  const out: NewsArticle[] = [];
  const seen = new Set<unknown>();
  // Walk to find every object with title + publishedAt (doesn't depend on the exact position in the data tree).
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== 'object' || depth > 12 || seen.has(node)) return;
    seen.add(node);
    if (Array.isArray(node)) {
      node.forEach((n) => walk(n, depth + 1));
      return;
    }
    const o = node as Record<string, unknown>;
    if (typeof o.title === 'string' && typeof o.publishedAt === 'string') {
      const published = Date.parse(o.publishedAt);
      const desc = o.description as { body?: unknown } | string | undefined;
      const body = typeof desc === 'string' ? desc : typeof desc?.body === 'string' ? desc.body : '';
      const payload = (o.action as { payload?: { url?: unknown } } | undefined)?.payload;
      const rawUrl = typeof payload?.url === 'string' ? payload.url : null;
      if (Number.isFinite(published)) {
        out.push({
          title: o.title,
          description: stripHtml(body),
          publishedAt: published,
          url: safeNewsUrl(rawUrl),
        });
      }
    }
    Object.values(o).forEach((v) => walk(v, depth + 1));
  };
  walk(data, 0);
  return out;
}

// ---------- Detect Night Market + extract dates ----------

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';

/** Dates (month + day) appearing in the text, in order: "December 11", "Dec. 11", "11 December", "11/12" (day/month). */
export function extractDates(text: string): { month: number; day: number }[] {
  const found: { index: number; month: number; day: number }[] = [];
  const push = (index: number, month: number, day: number) => {
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) found.push({ index, month, day });
  };
  const monthFirst = new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'gi');
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`, 'gi');
  const numeric = /\b(\d{1,2})\/(\d{1,2})\b/g; // day/month format (Vietnamese posts)
  for (const m of text.matchAll(monthFirst)) push(m.index ?? 0, MONTHS[m[1].toLowerCase().slice(0, 3)], Number(m[2]));
  for (const m of text.matchAll(dayFirst)) push(m.index ?? 0, MONTHS[m[2].toLowerCase().slice(0, 3)], Number(m[1]));
  for (const m of text.matchAll(numeric)) push(m.index ?? 0, Number(m[2]) - 1, Number(m[1]));
  return found.sort((a, b) => a.index - b.index).map(({ month, day }) => ({ month, day }));
}

/** Assign a year to a (yearless) date so it is closest to the post date: no more than 7 days before the post date. */
function toTimestamp({ month, day }: { month: number; day: number }, after: number): number {
  const base = new Date(after);
  for (const year of [base.getUTCFullYear(), base.getUTCFullYear() + 1]) {
    const t = Date.UTC(year, month, day);
    if (t >= after - 7 * DAY_MS) return t;
  }
  return Date.UTC(base.getUTCFullYear() + 1, month, day);
}

const NIGHT_MARKET_RE = /night\s*market|chợ\s*đêm/i;

/** Latest Night Market announcement (within the last 45 days), with open / close dates if readable. */
export function findNightMarketAnnouncement(articles: NewsArticle[], now: number): NightMarketAnnouncement | null {
  const recent = articles
    .filter((a) => now - a.publishedAt <= MAX_AGE_MS && a.publishedAt <= now + DAY_MS)
    .sort((a, b) => b.publishedAt - a.publishedAt);
  for (const a of recent) {
    const text = `${a.title} ${a.description}`;
    const dates = extractDates(text).map((d) => toTimestamp(d, a.publishedAt));
    // Title mentions Night Market → definitely an announcement. Only the description mentions it (e.g. patch notes fixing a Night Market bug) → a date is required.
    const isAnnouncement = NIGHT_MARKET_RE.test(a.title) || (NIGHT_MARKET_RE.test(a.description) && dates.length > 0);
    if (!isAnnouncement) continue;
    const startsAt = dates[0] ?? null;
    // Close date = first date after the open date (skip repeated / misread dates).
    const endsAt = startsAt === null ? null : (dates.find((d) => d > startsAt) ?? null);
    return { title: a.title, url: a.url, publishedAt: a.publishedAt, startsAt, endsAt };
  }
  return null;
}

// ---------- Fetch + save ----------

export function readStoredAnnouncement(): NightMarketAnnouncement | null {
  return readJSON<StoredNews>(appStorage, STORE_KEY)?.announcement ?? null;
}

/** Fetch the news page (if more than 12 hours have passed, or `force`), save any Night Market announcement found. Network error → keep old data. */
export async function refreshNightMarketNews(now = Date.now(), force = false): Promise<NightMarketAnnouncement | null> {
  const stored = readJSON<StoredNews>(appStorage, STORE_KEY);
  if (!force && stored && now - stored.checkedAt < NEWS_REFRESH_MS) return stored.announcement;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(NEWS_URL, { signal: controller.signal, headers: { Accept: 'text/html' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const announcement = findNightMarketAnnouncement(parseNewsHtml(await res.text()), now);
    writeJSON(appStorage, STORE_KEY, { checkedAt: now, announcement } satisfies StoredNews);
    return announcement;
  } catch {
    return stored?.announcement ?? null;
  } finally {
    clearTimeout(timer);
  }
}

/** Night Market announcement for the UI: shows the saved copy immediately, refetches automatically when stale. */
export function useNightMarketNews(): NightMarketAnnouncement | null {
  const [raw] = useMMKVString(STORE_KEY, appStorage);
  useQuery({
    queryKey: ['riot-news', 'night-market'],
    queryFn: () => refreshNightMarketNews(),
    staleTime: NEWS_REFRESH_MS,
  });
  if (!raw) return null;
  try {
    return (JSON.parse(raw) as StoredNews).announcement;
  } catch {
    return null;
  }
}

const MONTH_SHORT_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Date Riot wrote in the post (00:00 UTC mark, not shifted by the device time zone): "11/12" (vi) or "Dec 11" (en). */
export function formatNewsDate(t: number, lang: 'vi' | 'en'): string {
  const d = new Date(t);
  return lang === 'en'
    ? `${MONTH_SHORT_EN[d.getUTCMonth()]} ${d.getUTCDate()}`
    : `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Number of days from today's shop date (YYYY-MM-DD) to the 00:00 UTC mark `t` (negative if already past). */
export function daysUntil(t: number, todayKey: string): number {
  return Math.round((t - Date.parse(`${todayKey}T00:00:00Z`)) / DAY_MS);
}
