/** Types for Riot's internal APIs (auth + pd.{shard}.a.pvp.net). */

// ---------- Auth ----------

export interface RiotTokens {
  accessToken: string;
  idToken: string;
  /** Unix ms when the access_token expires. */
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
  /** Level-1 UUIDs (levels[0].uuid) of the 4 skins. */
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
  /** Riot's secondary stores — currently the E-sports store (VCT team bundles). */
  PluginStores?: PluginStore[];
}

export interface PurchaseInformation {
  /** Bundle UUID on valorant-api. */
  DataAssetID: string;
  OfferID: string;
  Cost: CostMap;
  DiscountedCost?: CostMap | null;
  DiscountedPercentage?: number;
  Rewards: StoreReward[] | null;
}

/** A team bundle: bundle info + each item inside (SubOffers). */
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
  /** Only in v2 (dropped by Riot). */
  Sprays?: LoadoutSpray[];
  /** v3: equipped sprays / expressions. */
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

/** A ranked match in GET /mmr/v1/players/{puuid}/competitiveupdates. */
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

// ---------- Entitlements (owned items) ----------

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

/** A round in the match details. */
export interface MatchRound {
  roundNum: number;
  roundResult: string;
  /** "Elimination" | "Detonate" | "Defuse" | "" (time ran out). */
  roundResultCode: string;
  winningTeam: string;
  playerStats:
    | {
        subject: string;
        score: number;
        damage: { receiver: string; damage: number; legshots: number; bodyshots: number; headshots: number }[] | null;
        kills?: MatchKill[] | null;
        /** Gear bought in the round: `weapon` is the primary weapon UUID (UPPERCASE). */
        economy?: { weapon?: string | null; armor?: string | null; loadoutValue?: number; spent?: number } | null;
        /** Player was AFK this round. */
        wasAfk?: boolean;
      }[]
    | null;
  /** Role of the round-winning team: "Attacker" | "Defender". */
  winningTeamRole?: string | null;
  /** PUUID of the player who got the round's first kill. */
  firstBloodPlayer?: string | null;
}

export interface MatchKill {
  /** ms since the start of the round. */
  roundTime: number;
  killer: string;
  victim: string;
  finishingDamage?: { damageType: string; damageItem: string; isSecondaryFireMode?: boolean } | null;
}

// ---------- Contracts (Battle Pass & missions) ----------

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
