/** Data types for valorant-api.com (trimmed when cached). */

export interface ApiResponse<T> {
  status: number;
  data: T;
}

export interface VersionInfo {
  manifestId: string;
  branch: string;
  version: string;
  buildVersion: string;
  engineVersion: string;
  riotClientVersion: string;
  riotClientBuild: string;
  buildDate: string;
}

export interface SkinChroma {
  uuid: string;
  displayName: string;
  displayIcon: string | null;
  fullRender: string | null;
  swatch: string | null;
  streamedVideo: string | null;
}

export interface SkinLevel {
  uuid: string;
  displayName: string;
  /** Example: "EEquippableSkinLevelItem::VFX" */
  levelItem: string | null;
  displayIcon: string | null;
  streamedVideo: string | null;
}

export interface WeaponSkin {
  uuid: string;
  displayName: string;
  themeUuid: string;
  contentTierUuid: string | null;
  displayIcon: string | null;
  wallpaper: string | null;
  chromas: SkinChroma[];
  levels: SkinLevel[];
}

/** Skin enriched with weapon info — the value stored in the index. */
export interface IndexedSkin extends WeaponSkin {
  weaponUuid: string;
  weaponName: string;
  /** Example: "Rifle", "Sidearm", "Melee"... (EEquippableCategory:: prefix removed) */
  weaponCategory: string;
}

export interface Weapon {
  uuid: string;
  displayName: string;
  category: string;
  defaultSkinUuid: string;
  displayIcon: string;
  shopData: { cost: number; category: string; categoryText: string } | null;
  skins: WeaponSkin[];
}

/** Trimmed weapon info for filtering. */
export interface WeaponSummary {
  uuid: string;
  displayName: string;
  category: string;
  displayIcon: string;
  defaultSkinUuid: string;
}

export interface Bundle {
  uuid: string;
  displayName: string;
  displayNameSubText: string | null;
  description: string;
  extraDescription: string | null;
  promoDescription: string | null;
  displayIcon: string;
  displayIcon2: string;
  verticalPromoImage: string | null;
}

export interface ContentTier {
  uuid: string;
  displayName: string;
  devName: string;
  rank: number;
  juiceValue: number;
  juiceCost: number;
  /** RRGGBBAA */
  highlightColor: string;
  displayIcon: string;
}

export interface BuddyLevel {
  uuid: string;
  charmLevel: number;
  displayName: string;
  displayIcon: string;
}

export interface Buddy {
  uuid: string;
  displayName: string;
  isHiddenIfNotOwned: boolean;
  themeUuid: string | null;
  displayIcon: string;
  levels: BuddyLevel[];
}

export interface PlayerCard {
  uuid: string;
  displayName: string;
  isHiddenIfNotOwned: boolean;
  themeUuid: string | null;
  displayIcon: string;
  smallArt: string;
  wideArt: string;
  largeArt: string;
}

export interface Spray {
  uuid: string;
  displayName: string;
  category: string | null;
  themeUuid: string | null;
  displayIcon: string;
  fullIcon: string | null;
  fullTransparentIcon: string | null;
  animationPng: string | null;
  animationGif: string | null;
}

export interface PlayerTitle {
  uuid: string;
  displayName: string | null;
  titleText: string | null;
  isHiddenIfNotOwned: boolean;
}

/** Accessory type returned by assetMapper when looking up by Riot UUID. */
export type AccessoryAsset =
  | { kind: 'buddy'; data: Buddy }
  | { kind: 'playercard'; data: PlayerCard }
  | { kind: 'spray'; data: Spray }
  | { kind: 'playertitle'; data: PlayerTitle };

/** A rank tier (from the latest CompetitiveTier table). */
export interface RankTier {
  tier: number;
  tierName: string;
  divisionName: string;
  /** RRGGBBAA */
  color: string;
  smallIcon: string | null;
  largeIcon: string | null;
}

export interface CompetitiveTierTable {
  uuid: string;
  assetObjectName: string;
  tiers: RankTier[];
}

export interface Season {
  uuid: string;
  displayName: string;
  /** "EAresSeasonType::Act" | "EAresSeasonType::Episode" | null */
  type: string | null;
  startTime: string;
  endTime: string;
}

/** Common display info for an item in the Storefront. */
export interface ItemDisplay {
  name: string;
  image: string | null;
  kind: 'skin' | 'buddy' | 'playercard' | 'spray' | 'playertitle' | 'unknown';
  /** Set if it's a skin — used to open the Skin Inspector / Wishlist. */
  skinLevelUuid?: string;
  contentTierUuid?: string | null;
}

export interface GameMap {
  uuid: string;
  displayName: string;
  /** Matches Riot's matchInfo.mapId, e.g. "/Game/Maps/Ascent/Ascent". */
  mapUrl: string;
  listViewIcon: string | null;
  splash: string | null;
}

export interface Agent {
  uuid: string;
  displayName: string;
  displayIconSmall: string | null;
  role: string | null;
}

/** Contract (Battle Pass / agent contract / event), trimmed. */
export interface ContractDefinition {
  uuid: string;
  displayName: string;
  displayIcon: string | null;
  /** "Season" | "Agent" | "Event" | ... */
  relationType: string | null;
  relationUuid: string | null;
  /** XP required for each level, in order (all chapters merged, Epilogue chapter excluded). */
  levelXp: number[];
}

export interface MissionDefinition {
  uuid: string;
  title: string | null;
  /** "EAresMissionType::Daily" | "EAresMissionType::Weekly" | ... */
  type: string | null;
  xpGrant: number;
  progressToComplete: number;
}
