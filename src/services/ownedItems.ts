import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { ITEM_TYPE } from '@/constants/currencies';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { getAuthSnapshot, useAuthStore } from '@/store/useAuthStore';

export interface OwnedItems {
  /** Every unlocked skin level UUID (including levels 2–5). Owning a skin ⇔ having levels[0].uuid. */
  skinLevels: string[];
  /** Unlocked color variant (chroma) UUIDs. */
  chromas: string[];
  fetchedAt: number;
}

const ownedKey = (puuid: string) => `owned:${puuid}`;

/** puuid is pinned from the start → results are always saved to the right account even if the user switches accounts midway. */
async function fetchOwnedItems(puuid: string): Promise<OwnedItems> {
  const [skinLevels, chromas] = await Promise.all([
    riotEndpoints.getOwnedItems(ITEM_TYPE.SKIN_LEVEL, puuid),
    riotEndpoints.getOwnedItems(ITEM_TYPE.SKIN_CHROMA, puuid),
  ]);
  const result: OwnedItems = { skinLevels, chromas, fetchedAt: Date.now() };
  // Account signed out while loading → don't rewrite the data that was just deleted.
  if (getAuthSnapshot().accounts[puuid]) writeJSON(appStorage, ownedKey(puuid), result);
  return result;
}

/**
 * Parsed owned-items cache shared by every screen using useOwnedItems (Arsenal, Profile, Collections,
 * Compare, Wishlist, Poster…): parse the stored list once per stored value instead of once per screen.
 */
let ownedParsed: { key: string; raw: string; value: OwnedItems | undefined } | null = null;

function readCachedOwned(puuid: string): OwnedItems | undefined {
  const key = ownedKey(puuid);
  const raw = appStorage.getString(key);
  if (raw === undefined) return undefined;
  if (ownedParsed && ownedParsed.key === key && ownedParsed.raw === raw) return ownedParsed.value;
  const value = readJSON<OwnedItems>(appStorage, key);
  ownedParsed = { key, raw, value };
  return value;
}

export function useOwnedItems() {
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  // Only read the MMKV cache when the account changes (don't re-parse a list of thousands of UUIDs on every render).
  const cached = useMemo(() => (puuid ? readCachedOwned(puuid) : undefined), [puuid]);

  const query = useQuery({
    queryKey: riotQueryKeys.owned(puuid, shard),
    queryFn: () => fetchOwnedItems(puuid!),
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
    /** true once data is available (from cache or API) and signed in. */
    ready: isAuthenticated && !!query.data,
    ownedLevels: sets.levels,
    ownedChromas: sets.chromas,
  };
}
