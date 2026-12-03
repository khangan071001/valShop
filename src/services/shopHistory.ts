import { useMemo } from 'react';
import { useMMKVString } from 'react-native-mmkv';

import { riotEndpoints } from '@/api/riotEndpoints';
import { CURRENCY } from '@/constants/currencies';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { updateShopWidget } from '@/services/widgetSync';
import { getAuthSnapshot } from '@/store/useAuthStore';
import type { StorefrontResponse } from '@/types/riot';

/** Giữ tối đa ~1 năm lịch sử cho mỗi tài khoản. */
const MAX_DAYS = 366;

export interface ShopSnapshot {
  /** Ngày shop theo UTC (YYYY-MM-DD) — shop đổi lúc 00:00 UTC = 07:00 giờ Việt Nam. */
  date: string;
  fetchedAt: number;
  offers: { levelUuid: string; price: number }[];
  bundleIds: string[];
  nightMarket?: { levelUuid: string; price: number; discountPercent: number }[];
}

export type ShopHistory = Record<string, ShopSnapshot>;

const historyKey = (puuid: string) => `history:${puuid}`;

/** Ngày shop hiện tại (UTC). */
export function shopDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Ngày của shop ĐANG BÁN (UTC), suy ra từ thời điểm reset kế tiếp trừ 24h — đúng cả khi máy chủ Riot
 * xoay shop trễ vài giây sau 00:00 UTC (lúc đó vẫn là shop của hôm qua).
 */
export function storeShopDate(store: StorefrontResponse, fetchedAt: number): string {
  const nextReset = fetchedAt + store.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000;
  return shopDateKey(nextReset - 86_400_000 + 60_000);
}

export function toSnapshot(store: StorefrontResponse, fetchedAt: number): ShopSnapshot {
  const prices = new Map(
    store.SkinsPanelLayout.SingleItemStoreOffers.map((o) => [o.OfferID, o.Cost[CURRENCY.VP] ?? 0]),
  );
  const bundles = store.FeaturedBundle.Bundles?.length ? store.FeaturedBundle.Bundles : [store.FeaturedBundle.Bundle];
  return {
    date: storeShopDate(store, fetchedAt),
    fetchedAt,
    offers: store.SkinsPanelLayout.SingleItemOffers.map((levelUuid) => ({
      levelUuid,
      price: prices.get(levelUuid) ?? 0,
    })),
    bundleIds: bundles.map((b) => b.DataAssetID),
    nightMarket: store.BonusStore?.BonusStoreOffers.map((o) => ({
      levelUuid: o.Offer.Rewards[0]?.ItemID ?? o.Offer.OfferID,
      price: o.DiscountCosts[CURRENCY.VP] ?? 0,
      discountPercent: o.DiscountPercent,
    })),
  };
}

export function saveSnapshot(puuid: string, snapshot: ShopSnapshot): void {
  // Tài khoản đã đăng xuất trong lúc đang tải shop → không ghi lại lịch sử vừa bị xóa.
  if (!getAuthSnapshot().accounts[puuid]) return;
  const key = historyKey(puuid);
  const history = readJSON<ShopHistory>(appStorage, key) ?? {};
  history[snapshot.date] = snapshot;
  const dates = Object.keys(history).sort();
  for (const old of dates.slice(0, Math.max(0, dates.length - MAX_DAYS))) delete history[old];
  writeJSON(appStorage, key, history);
}

export function clearHistory(puuid: string): void {
  appStorage.remove(historyKey(puuid));
}

/** Request Storefront đang chạy theo tài khoản: các lời gọi trùng lúc dùng chung một request. */
const inflight = new Map<string, Promise<StorefrontResponse>>();

/**
 * Tải Storefront và tự động lưu snapshot của ngày hôm nay.
 * Dùng chung cho màn hình Shop và tác vụ nền. Màn Shop và kiểm tra thông báo gọi cùng lúc khi mở app
 * → chỉ gửi MỘT request tới Riot.
 */
export function fetchAndRecordStorefront(puuid?: string): Promise<StorefrontResponse> {
  const id = puuid ?? getAuthSnapshot().activePuuid ?? undefined;
  const k = id ?? '_';
  const pending = inflight.get(k);
  if (pending) return pending;
  const task = loadStorefront(id).finally(() => inflight.delete(k));
  inflight.set(k, task);
  return task;
}

async function loadStorefront(id: string | undefined): Promise<StorefrontResponse> {
  const store = await riotEndpoints.getStorefront(id);
  const fetchedAt = Date.now();
  if (id) {
    saveSnapshot(id, toSnapshot(store, fetchedAt));
    const { activePuuid, accounts } = getAuthSnapshot();
    const account = accounts[id];
    if (id === activePuuid && account) updateShopWidget(store, account, fetchedAt);
  }
  return store;
}

/** Đọc lịch sử (ngoài React) — dùng cho thống kê và widget. */
export function readHistory(puuid: string): ShopSnapshot[] {
  const history = readJSON<ShopHistory>(appStorage, historyKey(puuid)) ?? {};
  return Object.values(history).sort((a, b) => b.date.localeCompare(a.date));
}

/** Danh sách snapshot (mới nhất trước), tự cập nhật khi MMKV thay đổi. */
export function useShopHistory(puuid: string | null): ShopSnapshot[] {
  const [raw] = useMMKVString(historyKey(puuid ?? '_'), appStorage);
  return useMemo(() => {
    if (!raw) return [];
    try {
      const history = JSON.parse(raw) as ShopHistory;
      return Object.values(history).sort((a, b) => b.date.localeCompare(a.date));
    } catch {
      return [];
    }
  }, [raw]);
}
