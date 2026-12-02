import { useMemo } from 'react';

import { readHistory, useShopHistory } from '@/services/shopHistory';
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
    const raw = new Map<string, { daily: number; night: number; days: Set<string>; accounts: Set<string> }>();
    const allDays = new Set<string>();
    for (const id of Object.keys(accounts)) {
      for (const snap of readHistory(id)) {
        allDays.add(snap.date);
        const add = (levelUuid: string, night: boolean) => {
          const s = raw.get(levelUuid) ?? { daily: 0, night: 0, days: new Set<string>(), accounts: new Set<string>() };
          if (night) s.night++;
          else s.daily++;
          s.days.add(snap.date);
          s.accounts.add(id);
          raw.set(levelUuid, s);
        };
        for (const o of snap.offers) add(o.levelUuid, false);
        for (const o of snap.nightMarket ?? []) add(o.levelUuid, true);
      }
    }

    const bySkin = new Map<string, AppearanceStat>();
    for (const [levelUuid, s] of raw) {
      const days = [...s.days].sort();
      const first = days[0];
      const last = days[days.length - 1];
      const everyDays =
        days.length >= 2 ? Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS / (days.length - 1)) : null;
      bySkin.set(levelUuid, { daily: s.daily, night: s.night, first, last, accounts: s.accounts.size, everyDays });
    }
    const sorted = [...allDays].sort();
    return { bySkin, trackedDays: allDays.size, since: sorted[0] ?? null };
  }, [accounts, active]);
}
