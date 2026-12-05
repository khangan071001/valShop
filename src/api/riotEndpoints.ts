import { riotClient } from '@/api/riotClient';
import { CURRENCY } from '@/constants/currencies';
import { translate } from '@/i18n';
import { getAuthSnapshot } from '@/store/useAuthStore';
import type {
  CompetitiveUpdatesResponse,
  ContractsResponse,
  MatchDetailsResponse,
  MatchHistoryResponse,
  MMRResponse,
  OwnedItemsResponse,
  PlayerLoadoutResponse,
  StorefrontResponse,
  WalletResponse,
} from '@/types/riot';

/** puuid of the given account, or the active account. */
function requirePuuid(puuid?: string | null): string {
  const id = puuid ?? getAuthSnapshot().activePuuid;
  if (!id) throw new Error(translate('Chưa đăng nhập tài khoản Riot.'));
  return id;
}

export interface WalletBalances {
  VP: number;
  RP: number;
  KC: number;
}

/**
 * Every endpoint takes `puuid` and PINS it to the request (`_puuid`): token, shard and URL all belong to that
 * account, even if the user switches accounts while a request/retry is in flight.
 */
const MATCH_CONCURRENCY = 4;
const matchInflight = new Map<string, Promise<MatchDetailsResponse>>();
let matchActive = 0;
const matchQueue: (() => void)[] = [];
/** Queued requests by match key — so the match details screen can move a request queued by background analysis to the front. */
const matchWaiting = new Map<string, () => void>();

function promoteMatch(key: string): void {
  const resolve = matchWaiting.get(key);
  if (!resolve) return;
  const i = matchQueue.indexOf(resolve);
  if (i > 0) {
    matchQueue.splice(i, 1);
    matchQueue.unshift(resolve);
  }
}

/** Simple queue: run `fn` when there's a free slot within MATCH_CONCURRENCY. */
async function withMatchSlot<T>(key: string, fn: () => Promise<T>, urgent = false): Promise<T> {
  // Free slot → take it now; no slot → wait for a running task to HAND OVER its slot directly (nobody cuts in between).
  // `urgent` (a match details screen the user just opened) → goes to the front of the queue, no waiting on background analysis.
  if (matchActive < MATCH_CONCURRENCY) matchActive++;
  else {
    await new Promise<void>((resolve) => {
      matchWaiting.set(key, resolve);
      if (urgent) matchQueue.unshift(resolve);
      else matchQueue.push(resolve);
    });
    matchWaiting.delete(key);
  }
  try {
    return await fn();
  } finally {
    const next = matchQueue.shift();
    if (next) next();
    else matchActive--;
  }
}

export const riotEndpoints = {
  /** Daily shop, Bundles, Accessories and Night Market (BonusStore). */
  async getStorefront(puuid?: string | null): Promise<StorefrontResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.post<StorefrontResponse>(`/store/v3/storefront/${id}`, {}, { _puuid: id });
    return res.data;
  },

  async getWallet(puuid?: string | null): Promise<WalletBalances> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<WalletResponse>(`/store/v1/wallet/${id}`, { _puuid: id });
    const b = res.data.Balances;
    return { VP: b[CURRENCY.VP] ?? 0, RP: b[CURRENCY.RP] ?? 0, KC: b[CURRENCY.KC] ?? 0 };
  },

  async getLoadout(puuid?: string | null): Promise<PlayerLoadoutResponse> {
    const id = requirePuuid(puuid);
    // Riot dropped v2 (404 RESOURCE_NOT_FOUND); v3 keeps Guns/Identity and replaces Sprays with ActiveExpressions.
    const res = await riotClient.get<PlayerLoadoutResponse>(`/personalization/v3/players/${id}/playerloadout`, {
      _puuid: id,
    });
    return res.data;
  },

  /** Owned ItemIDs for an item type (ITEM_TYPE.*). */
  async getOwnedItems(itemTypeId: string, puuid?: string | null): Promise<string[]> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<OwnedItemsResponse>(`/store/v1/entitlements/${id}/${itemTypeId}`, {
      _puuid: id,
    });
    return res.data.Entitlements.map((e) => e.ItemID);
  },

  /** Recent matches (ID + time + mode only). */
  async getMatchHistory(count = 20, puuid?: string | null): Promise<MatchHistoryResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<MatchHistoryResponse>(`/match-history/v1/history/${id}`, {
      params: { startIndex: 0, endIndex: count },
      _puuid: id,
    });
    return res.data;
  },

  getMatchDetails(matchId: string, puuid?: string | null, urgent = false): Promise<MatchDetailsResponse> {
    const id = requirePuuid(puuid);
    // Match summary + deep analysis + the details screen may need the same match → dedupe in-flight fetches,
    // and allow at most MATCH_CONCURRENCY match detail requests at once (avoids a burst of ~30 requests → 429).
    const key = `${id}:${matchId}`;
    const pending = matchInflight.get(key);
    if (pending) {
      if (urgent) promoteMatch(key);
      return pending;
    }
    const task = withMatchSlot(
      key,
      () =>
        riotClient
          .get<MatchDetailsResponse>(`/match-details/v1/matches/${encodeURIComponent(matchId)}`, { _puuid: id })
          .then((r) => r.data),
      urgent,
    ).finally(() => matchInflight.delete(key));
    matchInflight.set(key, task);
    return task;
  },

  /** Battle Pass / agent contract progress and daily/weekly missions. */
  async getContracts(puuid?: string | null): Promise<ContractsResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<ContractsResponse>(`/contracts/v1/contracts/${id}`, { _puuid: id });
    return res.data;
  },

  /** RR gains/losses of recent ranked matches (newest first). */
  async getCompetitiveUpdates(count = 20, puuid?: string | null): Promise<CompetitiveUpdatesResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<CompetitiveUpdatesResponse>(`/mmr/v1/players/${id}/competitiveupdates`, {
      params: { startIndex: 0, endIndex: count, queue: 'competitive' },
      _puuid: id,
    });
    return res.data;
  },

  /** One page of RR history (startIndex..endIndex, Riot caps it at 20 matches per page). */
  async getCompetitiveUpdatesPage(startIndex: number, endIndex: number, puuid?: string | null): Promise<CompetitiveUpdatesResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<CompetitiveUpdatesResponse>(`/mmr/v1/players/${id}/competitiveupdates`, {
      params: { startIndex, endIndex, queue: 'competitive' },
      _puuid: id,
    });
    return res.data;
  },

  async getMMR(puuid?: string | null): Promise<MMRResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<MMRResponse>(`/mmr/v1/players/${id}`, { _puuid: id });
    return res.data;
  },
};

/** React Query keys (include puuid + shard so caches are separated per account). */
export const riotQueryKeys = {
  storefront: (puuid: string | null, shard: string) => ['riot', 'storefront', puuid, shard] as const,
  wallet: (puuid: string | null, shard: string) => ['riot', 'wallet', puuid, shard] as const,
  loadout: (puuid: string | null, shard: string) => ['riot', 'loadout', puuid, shard] as const,
  mmr: (puuid: string | null, shard: string) => ['riot', 'mmr', puuid, shard] as const,
  rrHistory: (puuid: string | null, shard: string) => ['riot', 'rrHistory', puuid, shard] as const,
  matches: (puuid: string | null, shard: string) => ['riot', 'matches', puuid, shard] as const,
  contracts: (puuid: string | null, shard: string) => ['riot', 'contracts', puuid, shard] as const,
  owned: (puuid: string | null, shard: string) => ['riot', 'owned', puuid, shard] as const,
};
