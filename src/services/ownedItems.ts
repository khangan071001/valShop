import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo } from 'react';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { ITEM_TYPE } from '@/constants/currencies';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { getAuthSnapshot, useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';

export interface OwnedItems {
  /** Mọi UUID cấp độ skin đã mở khóa (gồm cả cấp 2–5). Sở hữu skin ⇔ có levels[0].uuid. */
  skinLevels: string[];
  /** UUID biến thể màu đã mở khóa. */
  chromas: string[];
  fetchedAt: number;
}

const ownedKey = (puuid: string) => `owned:${puuid}`;

/** Tải danh sách đã sở hữu và lưu MMKV để lần sau hiển thị tức thì (kể cả khi offline). */
async function fetchOwnedItems(): Promise<OwnedItems> {
  const [skinLevels, chromas] = await Promise.all([
    riotEndpoints.getOwnedItems(ITEM_TYPE.SKIN_LEVEL),
    riotEndpoints.getOwnedItems(ITEM_TYPE.SKIN_CHROMA),
  ]);
  const result: OwnedItems = { skinLevels, chromas, fetchedAt: Date.now() };
  const { puuid } = getAuthSnapshot();
  if (puuid) writeJSON(appStorage, ownedKey(puuid), result);
  return result;
}

export function useOwnedItems() {
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const cached = puuid ? readJSON<OwnedItems>(appStorage, ownedKey(puuid)) : undefined;

  const query = useQuery({
    queryKey: riotQueryKeys.owned(puuid, shard),
    queryFn: fetchOwnedItems,
    enabled: isAuthenticated && !!puuid,
    initialData: cached,
    initialDataUpdatedAt: cached?.fetchedAt,
    staleTime: 10 * 60 * 1000,
  });

  const sets = useMemo(
    () => ({
      levels: new Set(query.data?.skinLevels ?? []),
      chromas: new Set(query.data?.chromas ?? []),
    }),
    [query.data],
  );

  return {
    ...query,
    /** true khi đã có dữ liệu (từ cache hoặc API) và đang đăng nhập. */
    ready: isAuthenticated && !!query.data,
    ownedLevels: sets.levels,
    ownedChromas: sets.chromas,
  };
}

/**
 * Tự bỏ khỏi Wishlist những skin đã mua. Wishlist dùng chung cho mọi tài khoản, nên chỉ bỏ
 * khi skin đã có ở TẤT CẢ tài khoản (và mọi tài khoản đều đã có dữ liệu sở hữu).
 */
export function useOwnedWishlistCleanup() {
  const { ready, data } = useOwnedItems();
  const accounts = useAuthStore((s) => s.accounts);
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const removeMany = useWishlistStore((s) => s.removeMany);

  useEffect(() => {
    if (!ready || wishlist.length === 0) return;
    const perAccount = Object.keys(accounts).map((id) => readJSON<OwnedItems>(appStorage, ownedKey(id)));
    if (perAccount.length === 0 || perAccount.some((o) => !o)) return;
    const sets = perAccount.map((o) => new Set(o!.skinLevels));
    const ownedEverywhere = wishlist.filter((id) => sets.every((set) => set.has(id)));
    if (ownedEverywhere.length > 0) removeMany(ownedEverywhere);
  }, [ready, data, accounts, wishlist, removeMany]);
}
