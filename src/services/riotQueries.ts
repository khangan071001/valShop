import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { riotEndpoints, riotQueryKeys, type WalletBalances } from '@/api/riotEndpoints';
import { useLanguageStore } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { persistedInitial, writeQueryCache } from '@/services/queryCache';
import { fetchAndRecordStorefront } from '@/services/shopHistory';
import { updateShopWidget } from '@/services/widgetSync';
import { useAuthStore } from '@/store/useAuthStore';
import type {
  CompetitiveUpdatesResponse,
  MMRResponse,
  PlayerLoadoutResponse,
  StorefrontResponse,
} from '@/types/riot';

function useAccountKey() {
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return { puuid, shard, enabled: isAuthenticated && !!puuid };
}

/** The saved shop is still on sale (shop reset time not reached yet). Only called when React Query reads initialData. */
function storefrontStillValid(entry: { t: number; data: StorefrontResponse }): boolean {
  return entry.t + entry.data.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000 > Date.now();
}

/** Storefront shared by Shop, Night Market and Accessories; every fetch saves history automatically. */
export function useStorefront() {
  const { puuid, shard, enabled } = useAccountKey();
  const query = useQuery({
    queryKey: riotQueryKeys.storefront(puuid, shard),
    queryFn: async () => {
      // The persistent cache is written by the onStorefrontFetched listener (_layout.tsx) for every fetch.
      return fetchAndRecordStorefront(puuid ?? undefined);
    },
    // Show the previous shop immediately if it has NOT expired yet (shop reset not passed), then refetch in the background.
    ...persistedInitial<StorefrontResponse>(
      'storefront',
      puuid,
      shard,
      storefrontStillValid,
    ),
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  // Account switched and the shop came from cache (no network call) → still update the widget for the viewed account.
  // Also redraw when skin data just finished loading (first run: shop arrives before skin data → "New skin" names) or the language changes.
  const { data, dataUpdatedAt } = query;
  const { data: assetIndex } = useAssetIndex();
  const lang = useLanguageStore((s) => s.lang);
  useEffect(() => {
    const account = puuid ? useAuthStore.getState().accounts[puuid] : undefined;
    if (data && account) updateShopWidget(data, account, dataUpdatedAt);
  }, [data, dataUpdatedAt, puuid, assetIndex, lang]);

  return query;
}

export function useWallet() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.wallet(puuid, shard),
    queryFn: async () => {
      const data = await riotEndpoints.getWallet(puuid);
      writeQueryCache('wallet', puuid, shard, data);
      return data;
    },
    ...persistedInitial<WalletBalances>('wallet', puuid, shard),
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useLoadout() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.loadout(puuid, shard),
    queryFn: async () => {
      const data = await riotEndpoints.getLoadout(puuid);
      writeQueryCache('loadout', puuid, shard, data);
      return data;
    },
    ...persistedInitial<PlayerLoadoutResponse>('loadout', puuid, shard),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useMMR() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.mmr(puuid, shard),
    queryFn: async () => {
      const data = await riotEndpoints.getMMR(puuid);
      writeQueryCache('mmr', puuid, shard, data);
      return data;
    },
    ...persistedInitial<MMRResponse>('mmr', puuid, shard),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/** RR progression over the last 20 ranked matches (persistently cached → shows instantly when opening Profile). */
export function useRRHistory() {
  const { puuid, shard, enabled: loggedIn } = useAccountKey();
  // Pro feature: the free version doesn't call this API.
  const isPro = useProStore((s) => s.isPro);
  const enabled = loggedIn && isPro;
  return useQuery({
    queryKey: riotQueryKeys.rrHistory(puuid, shard),
    queryFn: async () => {
      const data = await riotEndpoints.getCompetitiveUpdates(20, puuid);
      writeQueryCache('rrHistory', puuid, shard, data);
      return data;
    },
    ...persistedInitial<CompetitiveUpdatesResponse>('rrHistory', puuid, shard),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Refresh the shop + wallet when the countdown hits 00:00:00.
 * Waits a few seconds since Riot's servers usually rotate the shop a bit late.
 */
/** Loop guard: several countdowns expiring together / Riot rotating late → refresh at most once every 30 seconds. */
let lastResetAt = 0;
let pendingReset: ReturnType<typeof setTimeout> | null = null;
/** Consecutive refreshes (< 2 minutes apart) — if Riot keeps returning ≈ 0 time left, stop after 10 instead of calling forever. */
let resetStreak = 0;
const MAX_RESET_STREAK = 10;

export function useShopResetHandler() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    // A refresh is already pending → skip. Within 30 seconds of the last one (Riot rotates late, refetching still returns the old shop
    // with ≈ 0 time left) RESCHEDULE at the 30-second mark — don't just drop it, or we'd get stuck on yesterday's shop at 00:00:00.
    if (pendingReset) return;
    resetStreak = Date.now() - lastResetAt < 120_000 ? resetStreak + 1 : 0;
    if (resetStreak > MAX_RESET_STREAK) return;
    const wait = Math.max(5_000, lastResetAt + 30_000 - Date.now());
    pendingReset = setTimeout(() => {
      pendingReset = null;
      lastResetAt = Date.now();
      queryClient.invalidateQueries({ queryKey: ['riot', 'storefront'] });
      queryClient.invalidateQueries({ queryKey: ['riot', 'wallet'] });
    }, wait);
  }, [queryClient]);
}
