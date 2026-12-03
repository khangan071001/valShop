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

/** Shop đã lưu vẫn còn đang bán (chưa tới giờ đổi shop). Chỉ gọi khi React Query lấy initialData. */
function storefrontStillValid(entry: { t: number; data: StorefrontResponse }): boolean {
  return entry.t + entry.data.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000 > Date.now();
}

/** Storefront dùng chung cho Shop, Chợ Đêm và Phụ kiện; mỗi lần tải đều tự lưu lịch sử. */
export function useStorefront() {
  const { puuid, shard, enabled } = useAccountKey();
  const query = useQuery({
    queryKey: riotQueryKeys.storefront(puuid, shard),
    queryFn: async () => {
      const data = await fetchAndRecordStorefront(puuid ?? undefined);
      writeQueryCache('storefront', puuid, shard, data);
      return data;
    },
    // Hiện ngay shop lần trước nếu shop đó CHƯA hết hạn (chưa qua giờ đổi shop), rồi tải lại ở nền.
    ...persistedInitial<StorefrontResponse>(
      'storefront',
      puuid,
      shard,
      storefrontStillValid,
    ),
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  // Đổi tài khoản mà shop lấy từ cache (không gọi mạng) → vẫn cập nhật widget theo tài khoản đang xem.
  // Vẽ lại cả khi dữ liệu skin vừa tải xong (lần đầu: shop về trước dữ liệu skin → tên "Skin mới") hoặc đổi ngôn ngữ.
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

/** Tiến trình RR 20 trận xếp hạng gần nhất (có cache bền → mở Hồ sơ là thấy ngay). */
export function useRRHistory() {
  const { puuid, shard, enabled: loggedIn } = useAccountKey();
  // Tính năng Pro: bản miễn phí không gọi API này.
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
 * Làm mới shop + ví khi đồng hồ về 00:00:00.
 * Đợi vài giây vì máy chủ Riot thường xoay shop trễ một chút.
 */
/** Chống vòng lặp: nhiều đồng hồ cùng hết giờ / Riot xoay shop trễ → chỉ làm mới tối đa 1 lần mỗi 30 giây. */
let lastResetAt = 0;
let pendingReset: ReturnType<typeof setTimeout> | null = null;
/** Số lần làm mới liên tiếp (cách nhau < 2 phút) — Riot cứ trả về thời gian ≈ 0 thì dừng sau 10 lần, không gọi mãi. */
let resetStreak = 0;
const MAX_RESET_STREAK = 10;

export function useShopResetHandler() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    // Đã có lần làm mới đang chờ → thôi. Trong vòng 30 giây kể từ lần trước (Riot xoay shop trễ, tải lại vẫn ra shop cũ
    // với thời gian còn lại ≈ 0) thì HẸN lại đúng mốc 30 giây — không bỏ luôn, kẻo kẹt shop hôm qua với 00:00:00.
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
