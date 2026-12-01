import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect } from 'react';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { fetchAndRecordStorefront } from '@/services/shopHistory';
import { updateShopWidget } from '@/services/widgetSync';
import { useAuthStore } from '@/store/useAuthStore';

function useAccountKey() {
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  return { puuid, shard, enabled: isAuthenticated && !!puuid };
}

/** Storefront dùng chung cho Shop, Chợ Đêm và Phụ kiện; mỗi lần tải đều tự lưu lịch sử. */
export function useStorefront() {
  const { puuid, shard, enabled } = useAccountKey();
  const query = useQuery({
    queryKey: riotQueryKeys.storefront(puuid, shard),
    queryFn: () => fetchAndRecordStorefront(puuid ?? undefined),
    enabled,
    staleTime: 5 * 60 * 1000,
  });

  // Đổi tài khoản mà shop lấy từ cache (không gọi mạng) → vẫn cập nhật widget theo tài khoản đang xem.
  const { data, dataUpdatedAt } = query;
  useEffect(() => {
    const account = puuid ? useAuthStore.getState().accounts[puuid] : undefined;
    if (data && account) updateShopWidget(data, account, dataUpdatedAt);
  }, [data, dataUpdatedAt, puuid]);

  return query;
}

export function useWallet() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.wallet(puuid, shard),
    queryFn: () => riotEndpoints.getWallet(puuid),
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useLoadout() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.loadout(puuid, shard),
    queryFn: () => riotEndpoints.getLoadout(puuid),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useMMR() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.mmr(puuid, shard),
    queryFn: () => riotEndpoints.getMMR(puuid),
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

export function useShopResetHandler() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    const now = Date.now();
    if (now - lastResetAt < 30_000) return;
    lastResetAt = now;
    setTimeout(() => {
      queryClient.invalidateQueries({ queryKey: ['riot', 'storefront'] });
      queryClient.invalidateQueries({ queryKey: ['riot', 'wallet'] });
    }, 5_000);
  }, [queryClient]);
}
