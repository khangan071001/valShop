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
/**
 * Giờ đổi shop (00:00 UTC) + `minutesAfter`, theo GIỜ CỦA MÁY ("07:05" ở Việt Nam, "19:05" ở New York…).
 */
export function shopResetLocalTime(minutesAfter = 0): string {
  // Lấy mốc của HÔM NAY (không phải một ngày cố định) để tính đúng giờ mùa hè (DST) ở nơi có đổi giờ.
  const d = new Date();
  d.setUTCHours(0, minutesAfter, 0, 0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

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
  // Shop hôm nay đã lưu y hệt (mở app nhiều lần trong ngày) → không ghi lại, khỏi đánh thức mọi màn đang nghe lịch sử.
  const prev = history[snapshot.date];
  if (prev && JSON.stringify({ ...prev, fetchedAt: 0 }) === JSON.stringify({ ...snapshot, fetchedAt: 0 })) return;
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

type StorefrontListener = (puuid: string, store: StorefrontResponse) => void;
const storefrontListeners = new Set<StorefrontListener>();
/**
 * Báo mỗi lần tải được shop (kể cả từ lần kiểm tra thông báo khi mở / quay lại app) — để màn Shop dùng luôn shop mới
 * thay vì vẫn hiện shop cũ trong khi widget đã đổi sang shop mới.
 */
export function onStorefrontFetched(listener: StorefrontListener): () => void {
  storefrontListeners.add(listener);
  return () => {
    storefrontListeners.delete(listener);
  };
}

async function loadStorefront(id: string | undefined): Promise<StorefrontResponse> {
  const store = await riotEndpoints.getStorefront(id);
  const fetchedAt = Date.now();
  if (id) {
    storefrontListeners.forEach((l) => l(id, store));
    saveSnapshot(id, toSnapshot(store, fetchedAt));
    const { activePuuid, accounts } = getAuthSnapshot();
    const account = accounts[id];
    if (id === activePuuid && account) updateShopWidget(store, account, fetchedAt);
  }
  return store;
}

/**
 * Bản đã parse gần nhất của mỗi khóa lịch sử. Lịch sử tới ~366 ngày được nhiều màn đọc cùng lúc
 * (Shop, Chợ Đêm, Yêu thích, thống kê…) → parse MỘT lần cho mỗi nội dung, các nơi khác dùng chung.
 * Mảng trả về dùng chung — KHÔNG sửa trực tiếp (copy trước khi sort/reverse).
 */
const parsed = new Map<string, { raw: string; list: ShopSnapshot[] }>();
const EMPTY: ShopSnapshot[] = [];

function parseHistory(key: string, raw: string | undefined): ShopSnapshot[] {
  if (!raw) return EMPTY;
  const hit = parsed.get(key);
  if (hit && hit.raw === raw) return hit.list;
  let list: ShopSnapshot[];
  try {
    // Bỏ bản ghi hỏng (thiếu ngày / danh sách skin) để các màn đọc lịch sử không lỗi.
    list = Object.values(JSON.parse(raw) as ShopHistory)
      .filter((s) => !!s && typeof s.date === 'string' && Array.isArray(s.offers))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    list = EMPTY;
  }
  parsed.set(key, { raw, list });
  return list;
}

/** Đọc lịch sử (ngoài React) — dùng cho thống kê và widget. */
export function readHistory(puuid: string): ShopSnapshot[] {
  const key = historyKey(puuid);
  return parseHistory(key, appStorage.getString(key));
}

/** Danh sách snapshot (mới nhất trước), tự cập nhật khi MMKV thay đổi. */
export function useShopHistory(puuid: string | null): ShopSnapshot[] {
  const key = historyKey(puuid ?? '_');
  const [raw] = useMMKVString(key, appStorage);
  return useMemo(() => parseHistory(key, raw), [key, raw]);
}
