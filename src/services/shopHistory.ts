import { useMemo } from 'react';
import { useMMKVString } from 'react-native-mmkv';

import { riotEndpoints } from '@/api/riotEndpoints';
import { CURRENCY } from '@/constants/currencies';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { updateShopWidget } from '@/services/widgetSync';
import { getAuthSnapshot } from '@/store/useAuthStore';
import type { StorefrontResponse } from '@/types/riot';

/** Keep at most ~1 year of history per account. */
const MAX_DAYS = 366;

export interface ShopSnapshot {
  /** Shop date in UTC (YYYY-MM-DD) — the shop resets at 00:00 UTC = 07:00 Vietnam time. */
  date: string;
  fetchedAt: number;
  offers: { levelUuid: string; price: number }[];
  bundleIds: string[];
  nightMarket?: { levelUuid: string; price: number; discountPercent: number }[];
}

export type ShopHistory = Record<string, ShopSnapshot>;

const historyKey = (puuid: string) => `history:${puuid}`;

/** Current shop date (UTC). */
/**
 * Shop reset time (00:00 UTC) + `minutesAfter`, in the DEVICE'S LOCAL TIME ("07:05" in Vietnam, "19:05" in New York…).
 */
export function shopResetLocalTime(minutesAfter = 0): string {
  // Use TODAY's reference point (not a fixed date) to handle daylight saving time (DST) correctly where clocks change.
  const d = new Date();
  d.setUTCHours(0, minutesAfter, 0, 0);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function shopDateKey(now = Date.now()): string {
  return new Date(now).toISOString().slice(0, 10);
}

/**
 * Date of the shop CURRENTLY ON SALE (UTC), derived from the next reset time minus 24h — correct even when Riot's servers
 * rotate the shop a few seconds after 00:00 UTC (at that moment it's still yesterday's shop).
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
  // Account signed out while the shop was loading → don't rewrite the history that was just deleted.
  if (!getAuthSnapshot().accounts[puuid]) return;
  const key = historyKey(puuid);
  const history = readJSON<ShopHistory>(appStorage, key) ?? {};
  // Today's shop already saved identically (app opened several times a day) → don't rewrite, to avoid waking every screen listening to history.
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

/** In-flight Storefront requests per account: concurrent calls share a single request. */
const inflight = new Map<string, Promise<StorefrontResponse>>();

/**
 * Fetch the Storefront and automatically save today's snapshot.
 * Shared by the Shop screen and the background task. The Shop screen and the notification check fire together on app launch
 * → only ONE request is sent to Riot.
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
 * Fires every time a shop is fetched (including from the notification check on opening / returning to the app) — so the Shop screen uses the new shop right away
 * instead of still showing the old shop while the widget has already switched to the new one.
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
 * Most recently parsed copy of each history key. History of up to ~366 days is read by many screens at once
 * (Shop, Night Market, Wishlist, stats…) → parse ONCE per content, other callers share it.
 * The returned array is shared — do NOT mutate it directly (copy before sort/reverse).
 */
const parsed = new Map<string, { raw: string; list: ShopSnapshot[] }>();
const EMPTY: ShopSnapshot[] = [];

function parseHistory(key: string, raw: string | undefined): ShopSnapshot[] {
  if (!raw) return EMPTY;
  const hit = parsed.get(key);
  if (hit && hit.raw === raw) return hit.list;
  let list: ShopSnapshot[];
  try {
    // Drop corrupted records (missing date / skin list) so screens reading history don't crash.
    list = Object.values(JSON.parse(raw) as ShopHistory)
      .filter((s) => !!s && typeof s.date === 'string' && Array.isArray(s.offers))
      .sort((a, b) => b.date.localeCompare(a.date));
  } catch {
    list = EMPTY;
  }
  parsed.set(key, { raw, list });
  return list;
}

/** Read history (outside React) — used for stats and widgets. */
export function readHistory(puuid: string): ShopSnapshot[] {
  const key = historyKey(puuid);
  return parseHistory(key, appStorage.getString(key));
}

/** List of snapshots (newest first), auto-updates when MMKV changes. */
export function useShopHistory(puuid: string | null): ShopSnapshot[] {
  const key = historyKey(puuid ?? '_');
  const [raw] = useMMKVString(key, appStorage);
  return useMemo(() => parseHistory(key, raw), [key, raw]);
}
