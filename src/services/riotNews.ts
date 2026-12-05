import { useQuery } from '@tanstack/react-query';
import { useMMKVString } from 'react-native-mmkv';

import { appStorage, readJSON, writeJSON } from '@/services/storage';

/**
 * Tin "Riot công bố Chợ Đêm" từ trang tin chính thức playvalorant.com.
 *
 * API của Riot không cho biết trước ngày Chợ Đêm → app đọc trang tin công khai (dữ liệu bài viết nhúng sẵn trong trang,
 * không cần đăng nhập), tìm bài nhắc tới Night Market và cố lấy ngày mở / đóng từ tiêu đề + mô tả.
 * Đây KHÔNG phải API chính thức: Riot đổi trang thì chỉ là không còn phát hiện được (không lỗi, không crash).
 */

export const NEWS_URL = 'https://playvalorant.com/en-us/news/';
const SITE = 'https://playvalorant.com';
const STORE_KEY = 'nightMarket.news';
const DAY_MS = 86_400_000;
/** Bài cũ hơn mức này không còn coi là thông báo cho đợt sắp tới. */
const MAX_AGE_MS = 45 * DAY_MS;
/** Đọc trang tin tối đa mỗi 12 giờ (mỗi lần ~500 KB). */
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
  /** Unix ms (00:00 UTC của ngày mở / đóng) — null nếu bài không ghi ngày. */
  startsAt: number | null;
  endsAt: number | null;
}

interface StoredNews {
  checkedAt: number;
  announcement: NightMarketAnnouncement | null;
}

// ---------- Đọc trang tin ----------

const stripHtml = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

/** Lấy danh sách bài viết từ HTML trang tin (dữ liệu JSON nhúng trong thẻ __NEXT_DATA__). Trả [] nếu không đọc được. */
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
  // Duyệt tìm mọi object có title + publishedAt (không phụ thuộc chính xác vào vị trí trong cây dữ liệu).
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
          url: rawUrl ? (rawUrl.startsWith('/') ? SITE + rawUrl : rawUrl) : null,
        });
      }
    }
    Object.values(o).forEach((v) => walk(v, depth + 1));
  };
  walk(data, 0);
  return out;
}

// ---------- Nhận diện Chợ Đêm + lấy ngày ----------

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11,
};
const MONTH_RE = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?';

/** Các ngày (tháng + ngày) xuất hiện trong văn bản, theo thứ tự: "December 11", "Dec. 11", "11 December", "11/12" (ngày/tháng). */
export function extractDates(text: string): { month: number; day: number }[] {
  const found: { index: number; month: number; day: number }[] = [];
  const push = (index: number, month: number, day: number) => {
    if (month >= 0 && month <= 11 && day >= 1 && day <= 31) found.push({ index, month, day });
  };
  const monthFirst = new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'gi');
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE}\\b`, 'gi');
  const numeric = /\b(\d{1,2})\/(\d{1,2})\b/g; // dạng ngày/tháng (bài tiếng Việt)
  for (const m of text.matchAll(monthFirst)) push(m.index ?? 0, MONTHS[m[1].toLowerCase().slice(0, 3)], Number(m[2]));
  for (const m of text.matchAll(dayFirst)) push(m.index ?? 0, MONTHS[m[2].toLowerCase().slice(0, 3)], Number(m[1]));
  for (const m of text.matchAll(numeric)) push(m.index ?? 0, Number(m[2]) - 1, Number(m[1]));
  return found.sort((a, b) => a.index - b.index).map(({ month, day }) => ({ month, day }));
}

/** Gắn năm cho ngày (không có năm) sao cho gần với ngày đăng bài nhất: không sớm hơn ngày đăng quá 7 ngày. */
function toTimestamp({ month, day }: { month: number; day: number }, after: number): number {
  const base = new Date(after);
  for (const year of [base.getUTCFullYear(), base.getUTCFullYear() + 1]) {
    const t = Date.UTC(year, month, day);
    if (t >= after - 7 * DAY_MS) return t;
  }
  return Date.UTC(base.getUTCFullYear() + 1, month, day);
}

const NIGHT_MARKET_RE = /night\s*market|chợ\s*đêm/i;

/** Bài công bố Chợ Đêm mới nhất (trong 45 ngày gần đây), kèm ngày mở / đóng nếu đọc được. */
export function findNightMarketAnnouncement(articles: NewsArticle[], now: number): NightMarketAnnouncement | null {
  const recent = articles
    .filter((a) => now - a.publishedAt <= MAX_AGE_MS && a.publishedAt <= now + DAY_MS)
    .sort((a, b) => b.publishedAt - a.publishedAt);
  for (const a of recent) {
    const text = `${a.title} ${a.description}`;
    const dates = extractDates(text).map((d) => toTimestamp(d, a.publishedAt));
    // Tiêu đề nhắc Chợ Đêm → chắc chắn là bài công bố. Chỉ mô tả nhắc (vd. patch notes sửa lỗi Chợ Đêm) → cần có ngày.
    const isAnnouncement = NIGHT_MARKET_RE.test(a.title) || (NIGHT_MARKET_RE.test(a.description) && dates.length > 0);
    if (!isAnnouncement) continue;
    const startsAt = dates[0] ?? null;
    // Ngày đóng = ngày đầu tiên sau ngày mở (bỏ qua ngày lặp / đọc nhầm).
    const endsAt = startsAt === null ? null : (dates.find((d) => d > startsAt) ?? null);
    return { title: a.title, url: a.url, publishedAt: a.publishedAt, startsAt, endsAt };
  }
  return null;
}

// ---------- Tải + lưu ----------

export function readStoredAnnouncement(): NightMarketAnnouncement | null {
  return readJSON<StoredNews>(appStorage, STORE_KEY)?.announcement ?? null;
}

/** Tải trang tin (nếu đã quá 12 giờ, hoặc `force`), lưu bài công bố Chợ Đêm tìm được. Lỗi mạng → giữ dữ liệu cũ. */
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

/** Bài công bố Chợ Đêm cho giao diện: hiện ngay bản đã lưu, tự tải lại khi cũ. */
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

/** Ngày Riot ghi trong bài (mốc 00:00 UTC, không đổi theo múi giờ máy): "11/12" (vi) hoặc "Dec 11" (en). */
export function formatNewsDate(t: number, lang: 'vi' | 'en'): string {
  const d = new Date(t);
  return lang === 'en'
    ? `${MONTH_SHORT_EN[d.getUTCMonth()]} ${d.getUTCDate()}`
    : `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Số ngày từ ngày shop hôm nay (YYYY-MM-DD) tới mốc 00:00 UTC `t` (âm nếu đã qua). */
export function daysUntil(t: number, todayKey: string): number {
  return Math.round((t - Date.parse(`${todayKey}T00:00:00Z`)) / DAY_MS);
}
