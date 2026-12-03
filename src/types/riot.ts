/** Kiểu dữ liệu cho các API nội bộ của Riot (auth + pd.{shard}.a.pvp.net). */

// ---------- Auth ----------

export interface RiotTokens {
  accessToken: string;
  idToken: string;
  /** Unix ms khi access_token hết hạn. */
  expiresAt: number;
}

export interface EntitlementsResponse {
  entitlements_token: string;
}

export interface UserInfoResponse {
  sub: string;
  country?: string;
  acct?: {
    type: number;
    state: string;
    adm: boolean;
    game_name: string;
    tag_line: string;
    created_at: number;
  };
}

// ---------- Storefront v3 ----------

export type CostMap = Record<string, number>;

export interface StoreReward {
  ItemTypeID: string;
  ItemID: string;
  Quantity: number;
}

export interface StoreOffer {
  OfferID: string;
  IsDirectPurchase: boolean;
  StartDate: string;
  Cost: CostMap;
  Rewards: StoreReward[];
}

export interface BundleItem {
  Item: {
    ItemTypeID: string;
    ItemID: string;
    Amount: number;
  };
  BasePrice: number;
  CurrencyID: string;
  DiscountPercent: number;
  DiscountedPrice: number;
  IsPromoItem: boolean;
}

export interface StoreBundle {
  ID: string;
  DataAssetID: string;
  CurrencyID: string;
  Items: BundleItem[];
  TotalBaseCost?: CostMap | null;
  TotalDiscountedCost?: CostMap | null;
  TotalDiscountPercent?: number;
  DurationRemainingInSeconds: number;
  WholesaleOnly: boolean;
}

export interface FeaturedBundle {
  Bundle: StoreBundle;
  Bundles: StoreBundle[];
  BundleRemainingDurationInSeconds: number;
}

export interface SkinsPanelLayout {
  /** UUID cấp độ 1 (levels[0].uuid) của 4 skin. */
  SingleItemOffers: string[];
  SingleItemStoreOffers: StoreOffer[];
  SingleItemOffersRemainingDurationInSeconds: number;
}

export interface AccessoryStoreOffer {
  Offer: StoreOffer;
  ContractID: string;
}

export interface AccessoryStore {
  AccessoryStoreOffers: AccessoryStoreOffer[];
  AccessoryStoreRemainingDurationInSeconds: number;
  StorefrontID: string;
}

export interface BonusStoreOffer {
  BonusOfferID: string;
  Offer: StoreOffer;
  DiscountPercent: number;
  DiscountCosts: CostMap;
  IsSeen: boolean;
}

export interface BonusStore {
  BonusStoreOffers: BonusStoreOffer[];
  BonusStoreRemainingDurationInSeconds: number;
}

export interface StorefrontResponse {
  FeaturedBundle: FeaturedBundle;
  SkinsPanelLayout: SkinsPanelLayout;
  AccessoryStore?: AccessoryStore;
  BonusStore?: BonusStore;
  /** Cửa hàng phụ của Riot — hiện là cửa hàng E-sports (gói đội tuyển VCT). */
  PluginStores?: PluginStore[];
}

export interface PurchaseInformation {
  /** UUID gói (bundle) trên valorant-api. */
  DataAssetID: string;
  OfferID: string;
  Cost: CostMap;
  DiscountedCost?: CostMap | null;
  DiscountedPercentage?: number;
  Rewards: StoreReward[] | null;
}

/** Một gói đội tuyển: thông tin gói + từng món bên trong (SubOffers). */
export interface EsportsOffer {
  PurchaseInformation: PurchaseInformation;
  SubOffers: { PurchaseInformation: PurchaseInformation }[] | null;
}

export interface PluginStore {
  PluginID: string;
  PluginOffers: { StoreOffers: EsportsOffer[]; RemainingDurationInSeconds: number } | null;
}

// ---------- Wallet ----------

export interface WalletResponse {
  Balances: Record<string, number>;
}

// ---------- Loadout ----------

export interface LoadoutGun {
  ID: string;
  SkinID: string;
  SkinLevelID: string;
  ChromaID: string;
  CharmInstanceID?: string;
  CharmID?: string;
  CharmLevelID?: string;
  Attachments: unknown[];
}

export interface LoadoutSpray {
  EquipSlotID: string;
  SprayID: string;
  SprayLevelID: string | null;
}

export interface PlayerLoadoutResponse {
  Subject: string;
  Version: number;
  Guns: LoadoutGun[];
  /** Chỉ có ở v2 (đã bị Riot bỏ). */
  Sprays?: LoadoutSpray[];
  /** v3: hình xịt / biểu cảm đang trang bị. */
  ActiveExpressions?: unknown[];
  Identity: {
    PlayerCardID: string;
    PlayerTitleID: string;
    AccountLevel: number;
    PreferredLevelBorderID: string;
    HideAccountLevel: boolean;
  };
  Incognito: boolean;
}

// ---------- MMR ----------

export interface SeasonalInfo {
  SeasonID: string;
  NumberOfWins: number;
  NumberOfWinsWithPlacements: number;
  NumberOfGames: number;
  Rank: number;
  CapstoneWins: number;
  LeaderboardRank: number;
  CompetitiveTier: number;
  RankedRating: number;
  WinsByTier: Record<string, number> | null;
  GamesNeededForRating: number;
  TotalWinsNeededForRank: number;
}

/** Một trận xếp hạng trong GET /mmr/v1/players/{puuid}/competitiveupdates. */
export interface CompetitiveUpdate {
  MatchID: string;
  MapID: string;
  SeasonID: string;
  MatchStartTime: number;
  TierAfterUpdate: number;
  TierBeforeUpdate: number;
  RankedRatingAfterUpdate: number;
  RankedRatingBeforeUpdate: number;
  RankedRatingEarned: number;
  IsPlacementMatch?: boolean;
}

export interface CompetitiveUpdatesResponse {
  Subject: string;
  Matches: CompetitiveUpdate[];
}

export interface MMRResponse {
  Version: number;
  Subject: string;
  NewPlayerExperienceFinished: boolean;
  QueueSkills: Record<
    string,
    {
      TotalGamesNeededForRating: number;
      TotalGamesNeededForLeaderboard: number;
      CurrentSeasonGamesNeededForRating: number;
      SeasonalInfoBySeasonID: Record<string, SeasonalInfo> | null;
    }
  >;
  LatestCompetitiveUpdate?: {
    MatchID: string;
    MapID: string;
    SeasonID: string;
    MatchStartTime: number;
    TierAfterUpdate: number;
    TierBeforeUpdate: number;
    RankedRatingAfterUpdate: number;
    RankedRatingBeforeUpdate: number;
    RankedRatingEarned: number;
    RankedRatingPerformanceBonus: number;
    CompetitiveMovement: string;
    AFKPenalty: number;
  };
  IsLeaderboardAnonymized: boolean;
  IsActRankBadgeHidden: boolean;
}

// ---------- Entitlements (vật phẩm đã sở hữu) ----------

export interface OwnedEntitlement {
  TypeID: string;
  ItemID: string;
  InstanceID?: string;
}

export interface OwnedItemsResponse {
  ItemTypeID: string;
  Entitlements: OwnedEntitlement[];
}

// ---------- Match history ----------

export interface MatchHistoryResponse {
  Subject: string;
  BeginIndex: number;
  EndIndex: number;
  Total: number;
  History: { MatchID: string; GameStartTime: number; QueueID: string }[];
}

export interface MatchDetailsResponse {
  matchInfo: {
    matchId: string;
    mapId: string;
    gameLengthMillis: number | null;
    gameStartMillis: number;
    queueID: string;
    isRanked: boolean;
    seasonId: string;
  };
  players: {
    subject: string;
    gameName: string;
    tagLine: string;
    teamId: string;
    characterId: string;
    competitiveTier: number;
    stats: { score: number; roundsPlayed: number; kills: number; deaths: number; assists: number } | null;
  }[];
  teams: { teamId: string; won: boolean; roundsPlayed: number; roundsWon: number; numPoints: number }[] | null;
  roundResults?: MatchRound[] | null;
}

/** Một round trong chi tiết trận. */
export interface MatchRound {
  roundNum: number;
  roundResult: string;
  /** "Elimination" | "Detonate" | "Defuse" | "" (hết giờ). */
  roundResultCode: string;
  winningTeam: string;
  playerStats:
    | {
        subject: string;
        score: number;
        damage: { receiver: string; damage: number; legshots: number; bodyshots: number; headshots: number }[] | null;
        kills?: MatchKill[] | null;
        /** Trang bị mua trong round: `weapon` là UUID súng chính (chữ HOA). */
        economy?: { weapon?: string | null; armor?: string | null; loadoutValue?: number; spent?: number } | null;
        /** Người chơi AFK trong round này. */
        wasAfk?: boolean;
      }[]
    | null;
  /** Vai trò của đội thắng round: "Attacker" | "Defender". */
  winningTeamRole?: string | null;
  /** PUUID người hạ gục đầu tiên trong round. */
  firstBloodPlayer?: string | null;
}

export interface MatchKill {
  /** ms tính từ đầu round. */
  roundTime: number;
  killer: string;
  victim: string;
  finishingDamage?: { damageType: string; damageItem: string; isSecondaryFireMode?: boolean } | null;
}

// ---------- Contracts (Battle Pass & nhiệm vụ) ----------

export interface ContractsResponse {
  Subject: string;
  Contracts: {
    ContractDefinitionID: string;
    ContractProgression: { TotalProgressionEarned: number };
    ProgressionLevelReached: number;
    ProgressionTowardsNextLevel: number;
  }[];
  ActiveSpecialContract: string | null;
  Missions: {
    ID: string;
    Objectives: Record<string, number> | null;
    Complete: boolean;
    ExpirationTime: string;
  }[];
  MissionMetadata?: {
    NPECompleted?: boolean;
    WeeklyCheckpoint?: string;
    WeeklyRefillTime?: string;
  };
}
