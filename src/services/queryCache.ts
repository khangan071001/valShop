import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { getAuthSnapshot } from '@/store/useAuthStore';

/**
 * Persistent cache (MMKV, encrypted) for Riot data so opening the app shows the previous data instantly;
 * React Query fetches fresh data in the background once it's stale (stale-while-revalidate).
 * Keys contain the PUUID → deleted automatically on sign-out (purgeAccountData deletes every key containing the PUUID).
 */
interface Entry<T> {
  /** Fetch time (ms) — used as dataUpdatedAt so the countdown timer and staleTime are computed correctly. */
  t: number;
  data: T;
}

const key = (kind: string, puuid: string, shard: string) => `qcache:${kind}:${puuid}:${shard}`;

/** Copies already read during this run (avoids re-parsing JSON on every render). */
const memo = new Map<string, Entry<unknown> | null>();

export function readQueryCache<T>(kind: string, puuid: string | null, shard: string): Entry<T> | undefined {
  if (!puuid) return undefined;
  const k = key(kind, puuid, shard);
  if (!memo.has(k)) memo.set(k, readJSON<Entry<unknown>>(appStorage, k) ?? null);
  return (memo.get(k) ?? undefined) as Entry<T> | undefined;
}

/** Clear an account's in-memory read copies (called when deleting account data on sign-out). */
export function clearQueryMemo(puuid: string): void {
  for (const k of memo.keys()) if (k.includes(puuid)) memo.delete(k);
}

export function writeQueryCache<T>(kind: string, puuid: string | null, shard: string, data: T): void {
  // Request returned AFTER the account signed out → don't rewrite the data that was just deleted.
  if (!puuid || !getAuthSnapshot().accounts[puuid]) return;
  const k = key(kind, puuid, shard);
  const entry: Entry<T> = { t: Date.now(), data };
  memo.set(k, entry);
  writeJSON(appStorage, k, entry);
}

/** initialData option for useQuery from the persistent cache. `usable` filters out expired copies. */
export function persistedInitial<T>(
  kind: string,
  puuid: string | null,
  shard: string,
  usable?: (entry: Entry<T>) => boolean,
) {
  const pick = () => {
    const entry = readQueryCache<T>(kind, puuid, shard);
    return entry && (!usable || usable(entry)) ? entry : undefined;
  };
  return {
    initialData: () => pick()?.data,
    initialDataUpdatedAt: () => pick()?.t,
  };
}
