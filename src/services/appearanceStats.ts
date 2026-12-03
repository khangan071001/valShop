import { useMemo } from 'react';

import { readHistory, useShopHistory, type ShopSnapshot } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';

const DAY_MS = 86_400_000;

export interface AppearanceStat {
  /** Số lần trong shop hằng ngày (mỗi tài khoản mỗi ngày tính 1 lần). */
  daily: number;
  /** Số lần trong Chợ Đêm. */
  night: number;
  /** Ngày shop (YYYY-MM-DD) đầu tiên / gần nhất skin xuất hiện. */
  first: string;
  last: string;
  /** Ngày xuất hiện liền trước `last` (null nếu mới thấy 1 ngày). */
  prev: string | null;
  /** Số tài khoản trên máy đã từng được bán skin này. */
  accounts: number;
  /** Trung bình bao nhiêu ngày skin ra một lần (cần ≥ 2 ngày khác nhau). */
  everyDays: number | null;
}

export interface AppearanceStats {
  bySkin: Map<string, AppearanceStat>;
  /** Số ngày shop khác nhau đã lưu (gộp mọi tài khoản). */
  trackedDays: number;
  /** Ngày đầu tiên có dữ liệu. */
  since: string | null;
}

/** Huy hiệu cho skin đang bán hôm nay: lần đầu thấy, hoặc lâu lắm mới ra lại. Null nếu không đáng chú ý. */
export function appearanceBadge(
  stats: AppearanceStats,
  levelUuid: string,
  today: string,
): { kind: 'new' } | { kind: 'return'; days: number } | null {
  const s = stats.bySkin.get(levelUuid);
  // Cần đủ lịch sử để "lần đầu" có ý nghĩa (người mới cài thì skin nào cũng là lần đầu).
  if (!s) return null;
  // Đã từng gặp ở Chợ Đêm thì không còn là "lần đầu thấy".
  if (!s.prev) return stats.trackedDays >= 7 && s.last === today && s.night === 0 ? { kind: 'new' } : null;
  const days = Math.round((Date.parse(today) - Date.parse(s.prev)) / DAY_MS);
  return days >= 60 ? { kind: 'return', days } : null;
}

/** Phần tính toán thuần (để test): lịch sử shop của từng tài khoản (mới nhất trước) → thống kê. */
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
    // Cũ → mới, để biết một thẻ Chợ Đêm đã có từ ngày trước chưa (một đợt Chợ Đêm kéo dài nhiều ngày = 1 lần).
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
    // Lần đầu / gần nhất: tính cả Chợ Đêm (vd. "đang bán hôm nay" khi skin đang ở Chợ Đêm).
    const seen = [...new Set([...s.days, ...s.nightDays])].sort();
    const first = seen[0];
    const last = seen[seen.length - 1];
    // "Bao lâu ra lại" / huy hiệu "lâu mới ra lại" chỉ xét shop hằng ngày (Chợ Đêm kéo dài nhiều ngày làm sai nhịp);
    // skin chỉ từng gặp ở Chợ Đêm thì dùng ngày Chợ Đêm.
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

/** Các tab đang mở cùng tính thống kê này: dữ liệu không đổi (cùng mảng đã parse) → dùng lại kết quả trước. */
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
 * Thống kê skin xuất hiện trong shop hằng ngày + Chợ Đêm, gộp lịch sử của MỌI tài khoản trên máy.
 * Chỉ là số liệu đã thấy — shop của Riot ngẫu nhiên nên không dùng để dự đoán.
 */
export function useAppearanceStats(): AppearanceStats {
  const accounts = useAuthStore((s) => s.accounts);
  const puuid = useAuthStore((s) => s.puuid);
  // Lịch sử tài khoản đang dùng thay đổi (vừa tải shop) → tính lại.
  const active = useShopHistory(puuid);

  return useMemo(() => {
    void active;
    return statsForAccounts(Object.keys(accounts));
  }, [accounts, active]);
}
