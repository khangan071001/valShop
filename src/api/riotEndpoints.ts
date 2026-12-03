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

/** puuid của tài khoản được chỉ định, hoặc tài khoản đang dùng. */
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
 * Mọi endpoint nhận `puuid` và GHIM nó vào request (`_puuid`): token, shard và URL đều thuộc đúng
 * tài khoản đó, kể cả khi người dùng đổi tài khoản giữa lúc request/thử lại đang chạy.
 */
const MATCH_CONCURRENCY = 4;
const matchInflight = new Map<string, Promise<MatchDetailsResponse>>();
let matchActive = 0;
const matchQueue: (() => void)[] = [];
/** Request đang xếp hàng theo khóa trận — để màn chi tiết trận đẩy lên đầu hàng request mà phân tích nền đã xếp. */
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

/** Hàng đợi đơn giản: chạy `fn` khi còn chỗ trống trong MATCH_CONCURRENCY. */
async function withMatchSlot<T>(key: string, fn: () => Promise<T>, urgent = false): Promise<T> {
  // Còn chỗ → chiếm ngay; hết chỗ → đợi người đang chạy TRAO chỗ trực tiếp (không ai chen vào giữa).
  // `urgent` (màn chi tiết trận người dùng vừa mở) → xếp lên đầu hàng đợi, không phải chờ phân tích nền.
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
  /** Shop hằng ngày, Bundle, Phụ kiện và Chợ Đêm (BonusStore). */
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
    // Riot đã bỏ v2 (404 RESOURCE_NOT_FOUND); v3 giữ nguyên Guns/Identity, thay Sprays bằng ActiveExpressions.
    const res = await riotClient.get<PlayerLoadoutResponse>(`/personalization/v3/players/${id}/playerloadout`, {
      _puuid: id,
    });
    return res.data;
  },

  /** Danh sách ItemID đã sở hữu theo loại vật phẩm (ITEM_TYPE.*). */
  async getOwnedItems(itemTypeId: string, puuid?: string | null): Promise<string[]> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<OwnedItemsResponse>(`/store/v1/entitlements/${id}/${itemTypeId}`, {
      _puuid: id,
    });
    return res.data.Entitlements.map((e) => e.ItemID);
  },

  /** Các trận gần nhất (chỉ ID + thời gian + chế độ). */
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
    // Tóm tắt trận + phân tích sâu + màn chi tiết cùng cần một trận → gộp lần tải trùng đang chạy dở,
    // và chỉ cho tối đa MATCH_CONCURRENCY request chi tiết trận chạy cùng lúc (tránh dồn ~30 request → 429).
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

  /** Tiến độ Battle Pass / hợp đồng đặc vụ và nhiệm vụ ngày/tuần. */
  async getContracts(puuid?: string | null): Promise<ContractsResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<ContractsResponse>(`/contracts/v1/contracts/${id}`, { _puuid: id });
    return res.data;
  },

  /** RR tăng/giảm của các trận xếp hạng gần nhất (mới nhất trước). */
  async getCompetitiveUpdates(count = 20, puuid?: string | null): Promise<CompetitiveUpdatesResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.get<CompetitiveUpdatesResponse>(`/mmr/v1/players/${id}/competitiveupdates`, {
      params: { startIndex: 0, endIndex: count, queue: 'competitive' },
      _puuid: id,
    });
    return res.data;
  },

  /** Một trang lịch sử RR (startIndex..endIndex, Riot giới hạn tối đa 20 trận mỗi trang). */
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

/** Query keys cho React Query (gắn puuid + shard để tự tách cache giữa các tài khoản). */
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
