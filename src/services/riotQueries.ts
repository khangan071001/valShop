import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { fetchAndRecordStorefront } from '@/services/shopHistory';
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
  return useQuery({
    queryKey: riotQueryKeys.storefront(puuid, shard),
    queryFn: () => fetchAndRecordStorefront(puuid ?? undefined),
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useWallet() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.wallet(puuid, shard),
    queryFn: riotEndpoints.getWallet,
    enabled,
    staleTime: 60 * 1000,
  });
}

export function useLoadout() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.loadout(puuid, shard),
    queryFn: riotEndpoints.getLoadout,
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

export function useMMR() {
  const { puuid, shard, enabled } = useAccountKey();
  return useQuery({
    queryKey: riotQueryKeys.mmr(puuid, shard),
    queryFn: riotEndpoints.getMMR,
    enabled,
    staleTime: 5 * 60 * 1000,
  });
}

/**
 * Làm mới shop + ví khi đồng hồ về 00:00:00.
 * Đợi vài giây vì máy chủ Riot thường xoay shop trễ một chút.
 */
export function useShopResetHandler() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    setTimeout(() => {
      queryClient.invalidateQueries({ queryKey: ['riot', 'storefront'] });
      queryClient.invalidateQueries({ queryKey: ['riot', 'wallet'] });
    }, 5_000);
  }, [queryClient]);
}
