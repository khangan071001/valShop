import { riotClient } from '@/api/riotClient';
import { CURRENCY } from '@/constants/currencies';
import { translate } from '@/i18n';
import { getAuthSnapshot } from '@/store/useAuthStore';
import type {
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
function requirePuuid(puuid?: string): string {
  const id = puuid ?? getAuthSnapshot().activePuuid;
  if (!id) throw new Error(translate('Chưa đăng nhập tài khoản Riot.'));
  return id;
}

export interface WalletBalances {
  VP: number;
  RP: number;
  KC: number;
}

export const riotEndpoints = {
  /** Shop hằng ngày, Bundle, Phụ kiện và Chợ Đêm (BonusStore). */
  async getStorefront(puuid?: string): Promise<StorefrontResponse> {
    const id = requirePuuid(puuid);
    const res = await riotClient.post<StorefrontResponse>(`/store/v3/storefront/${id}`, {}, { _puuid: id });
    return res.data;
  },

  async getWallet(): Promise<WalletBalances> {
    const res = await riotClient.get<WalletResponse>(`/store/v1/wallet/${requirePuuid()}`);
    const b = res.data.Balances;
    return { VP: b[CURRENCY.VP] ?? 0, RP: b[CURRENCY.RP] ?? 0, KC: b[CURRENCY.KC] ?? 0 };
  },

  async getLoadout(): Promise<PlayerLoadoutResponse> {
    const res = await riotClient.get<PlayerLoadoutResponse>(
      `/personalization/v2/players/${requirePuuid()}/playerloadout`,
    );
    return res.data;
  },

  /** Danh sách ItemID đã sở hữu theo loại vật phẩm (ITEM_TYPE.*). */
  async getOwnedItems(itemTypeId: string): Promise<string[]> {
    const res = await riotClient.get<OwnedItemsResponse>(`/store/v1/entitlements/${requirePuuid()}/${itemTypeId}`);
    return res.data.Entitlements.map((e) => e.ItemID);
  },

  /** 20 trận gần nhất (chỉ ID + thời gian + chế độ). */
  async getMatchHistory(count = 20): Promise<MatchHistoryResponse> {
    const res = await riotClient.get<MatchHistoryResponse>(`/match-history/v1/history/${requirePuuid()}`, {
      params: { startIndex: 0, endIndex: count },
    });
    return res.data;
  },

  async getMatchDetails(matchId: string): Promise<MatchDetailsResponse> {
    const res = await riotClient.get<MatchDetailsResponse>(`/match-details/v1/matches/${matchId}`);
    return res.data;
  },

  /** Tiến độ Battle Pass / hợp đồng đặc vụ và nhiệm vụ ngày/tuần. */
  async getContracts(): Promise<ContractsResponse> {
    const res = await riotClient.get<ContractsResponse>(`/contracts/v1/contracts/${requirePuuid()}`);
    return res.data;
  },

  async getMMR(): Promise<MMRResponse> {
    const res = await riotClient.get<MMRResponse>(`/mmr/v1/players/${requirePuuid()}`);
    return res.data;
  },
};

/** Query keys cho React Query (gắn puuid + shard để tự tách cache giữa các tài khoản). */
export const riotQueryKeys = {
  storefront: (puuid: string | null, shard: string) => ['riot', 'storefront', puuid, shard] as const,
  wallet: (puuid: string | null, shard: string) => ['riot', 'wallet', puuid, shard] as const,
  loadout: (puuid: string | null, shard: string) => ['riot', 'loadout', puuid, shard] as const,
  mmr: (puuid: string | null, shard: string) => ['riot', 'mmr', puuid, shard] as const,
  matches: (puuid: string | null, shard: string) => ['riot', 'matches', puuid, shard] as const,
  contracts: (puuid: string | null, shard: string) => ['riot', 'contracts', puuid, shard] as const,
  owned: (puuid: string | null, shard: string) => ['riot', 'owned', puuid, shard] as const,
};
