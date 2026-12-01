import { useQuery } from '@tanstack/react-query';

import { valorantApi } from '@/api/valorantApi';
import { ITEM_TYPE } from '@/constants/currencies';
import { API_LANGUAGE, getLang, translate } from '@/i18n';
import { assetStorage, readJSON, writeJSON } from '@/services/storage';
import type {
  AccessoryAsset,
  Agent,
  Buddy,
  Bundle,
  ContentTier,
  ContractDefinition,
  GameMap,
  IndexedSkin,
  ItemDisplay,
  MissionDefinition,
  PlayerCard,
  PlayerTitle,
  RankTier,
  Season,
  Spray,
  WeaponSummary,
} from '@/types/valorant';

/** Tăng số này khi đổi định dạng cache để buộc tải lại toàn bộ. */
const SCHEMA_VERSION = 3;

const KEY = {
  meta: 'meta',
  skins: 'idx:skins',
  weapons: 'idx:weapons',
  bundles: 'idx:bundles',
  tiers: 'idx:contenttiers',
  buddies: 'idx:buddies',
  cards: 'idx:playercards',
  sprays: 'idx:sprays',
  titles: 'idx:playertitles',
  ranks: 'idx:ranks',
  seasons: 'idx:seasons',
  maps: 'idx:maps',
  agents: 'idx:agents',
  contracts: 'idx:contracts',
  missions: 'idx:missions',
} as const;

export interface AssetMeta {
  schema: number;
  /** Ví dụ "13.10.00.5893614" */
  gameVersion: string;
  /** Giá trị cho header X-Riot-ClientVersion */
  riotClientVersion: string;
  /** Ngôn ngữ của dữ liệu (vi-VN / en-US). */
  language?: string;
  syncedAt: number;
}

export interface AssetIndex {
  meta: AssetMeta;
  /** key = skin.levels[0].uuid (đúng UUID mà Storefront của Riot trả về) */
  skinsByLevel: Record<string, IndexedSkin>;
  /** key = skin.uuid gốc -> levels[0].uuid */
  levelUuidBySkinUuid: Record<string, string>;
  weapons: WeaponSummary[];
  bundles: Record<string, Bundle>;
  contentTiers: Record<string, ContentTier>;
  /** key = buddy.levels[0].uuid */
  buddiesByLevel: Record<string, Buddy>;
  playerCards: Record<string, PlayerCard>;
  sprays: Record<string, Spray>;
  playerTitles: Record<string, PlayerTitle>;
  /** key = số tier (0–27) trong bảng rank mới nhất */
  rankTiers: Record<number, RankTier>;
  seasons: Season[];
  /** key = mapUrl (khớp matchInfo.mapId) */
  mapsByUrl: Record<string, GameMap>;
  agents: Record<string, Agent>;
  contracts: Record<string, ContractDefinition>;
  missions: Record<string, MissionDefinition>;
}

let memoryIndex: AssetIndex | null = null;
let inflight: Promise<AssetIndex> | null = null;

function byUuid<T extends { uuid: string }>(list: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const item of list) out[item.uuid] = item;
  return out;
}

function buildLevelUuidBySkinUuid(skinsByLevel: Record<string, IndexedSkin>) {
  const out: Record<string, string> = {};
  for (const [levelUuid, skin] of Object.entries(skinsByLevel)) out[skin.uuid] = levelUuid;
  return out;
}

/** Đọc chỉ mục từ MMKV (đồng bộ, ~0ms I/O). Trả về null nếu cache chưa có / sai schema. */
export function loadCachedIndex(): AssetIndex | null {
  if (memoryIndex) return memoryIndex;
  const meta = readJSON<AssetMeta>(assetStorage, KEY.meta);
  if (!meta || meta.schema !== SCHEMA_VERSION) return null;

  const skinsByLevel = readJSON<Record<string, IndexedSkin>>(assetStorage, KEY.skins);
  const weapons = readJSON<WeaponSummary[]>(assetStorage, KEY.weapons);
  const bundles = readJSON<Record<string, Bundle>>(assetStorage, KEY.bundles);
  const contentTiers = readJSON<Record<string, ContentTier>>(assetStorage, KEY.tiers);
  const buddiesByLevel = readJSON<Record<string, Buddy>>(assetStorage, KEY.buddies);
  const playerCards = readJSON<Record<string, PlayerCard>>(assetStorage, KEY.cards);
  const sprays = readJSON<Record<string, Spray>>(assetStorage, KEY.sprays);
  const playerTitles = readJSON<Record<string, PlayerTitle>>(assetStorage, KEY.titles);
  const rankTiers = readJSON<Record<number, RankTier>>(assetStorage, KEY.ranks);
  const seasons = readJSON<Season[]>(assetStorage, KEY.seasons);
  const mapsByUrl = readJSON<Record<string, GameMap>>(assetStorage, KEY.maps);
  const agents = readJSON<Record<string, Agent>>(assetStorage, KEY.agents);
  const contracts = readJSON<Record<string, ContractDefinition>>(assetStorage, KEY.contracts);
  const missions = readJSON<Record<string, MissionDefinition>>(assetStorage, KEY.missions);

  if (
    !skinsByLevel ||
    !weapons ||
    !bundles ||
    !contentTiers ||
    !buddiesByLevel ||
    !playerCards ||
    !sprays ||
    !playerTitles ||
    !rankTiers ||
    !seasons ||
    !mapsByUrl ||
    !agents ||
    !contracts ||
    !missions
  ) {
    return null;
  }

  memoryIndex = {
    meta,
    skinsByLevel,
    levelUuidBySkinUuid: buildLevelUuidBySkinUuid(skinsByLevel),
    weapons,
    bundles,
    contentTiers,
    buddiesByLevel,
    playerCards,
    sprays,
    playerTitles,
    rankTiers,
    seasons,
    mapsByUrl,
    agents,
    contracts,
    missions,
  };
  return memoryIndex;
}

async function downloadAndIndex(): Promise<AssetIndex> {
  const [version, weapons, bundles, tiers, buddies, cards, sprays, titles, ranks, seasons, maps, agents, contracts, missions] =
    await Promise.all([
    valorantApi.getVersion(),
    valorantApi.getWeapons(),
    valorantApi.getBundles(),
    valorantApi.getContentTiers(),
    valorantApi.getBuddies(),
    valorantApi.getPlayerCards(),
    valorantApi.getSprays(),
    valorantApi.getPlayerTitles(),
    valorantApi.getLatestCompetitiveTiers(),
    valorantApi.getSeasons(),
    valorantApi.getMaps(),
    valorantApi.getAgents(),
    valorantApi.getContracts(),
    valorantApi.getMissions(),
  ]);

  // Chỉ mục skin theo levels[0].uuid — bắt buộc để khớp Storefront.
  const skinsByLevel: Record<string, IndexedSkin> = {};
  const weaponSummaries: WeaponSummary[] = [];
  for (const weapon of weapons) {
    const category = weapon.category.replace('EEquippableCategory::', '');
    weaponSummaries.push({
      uuid: weapon.uuid,
      displayName: weapon.displayName,
      category,
      displayIcon: weapon.displayIcon,
      defaultSkinUuid: weapon.defaultSkinUuid,
    });
    for (const skin of weapon.skins) {
      const firstLevel = skin.levels[0];
      if (!firstLevel) continue;
      skinsByLevel[firstLevel.uuid] = {
        ...skin,
        weaponUuid: weapon.uuid,
        weaponName: weapon.displayName,
        weaponCategory: category,
      };
    }
  }

  // Buddy cũng được Riot bán theo UUID cấp 1.
  const buddiesByLevel: Record<string, Buddy> = {};
  for (const buddy of buddies) {
    const firstLevel = buddy.levels[0];
    if (firstLevel) buddiesByLevel[firstLevel.uuid] = buddy;
  }

  const meta: AssetMeta = {
    schema: SCHEMA_VERSION,
    gameVersion: version.version,
    riotClientVersion: version.riotClientVersion,
    language: API_LANGUAGE[getLang()],
    syncedAt: Date.now(),
  };

  const index: AssetIndex = {
    meta,
    skinsByLevel,
    levelUuidBySkinUuid: buildLevelUuidBySkinUuid(skinsByLevel),
    weapons: weaponSummaries,
    bundles: byUuid(bundles),
    contentTiers: byUuid(tiers),
    buddiesByLevel,
    playerCards: byUuid(cards),
    sprays: byUuid(sprays),
    playerTitles: byUuid(titles),
    rankTiers: Object.fromEntries(ranks.map((r) => [r.tier, r])),
    seasons,
    mapsByUrl: Object.fromEntries(maps.map((m) => [m.mapUrl, m])),
    agents: byUuid(agents),
    contracts: byUuid(contracts),
    missions: byUuid(missions),
  };

  writeJSON(assetStorage, KEY.skins, index.skinsByLevel);
  writeJSON(assetStorage, KEY.weapons, index.weapons);
  writeJSON(assetStorage, KEY.bundles, index.bundles);
  writeJSON(assetStorage, KEY.tiers, index.contentTiers);
  writeJSON(assetStorage, KEY.buddies, index.buddiesByLevel);
  writeJSON(assetStorage, KEY.cards, index.playerCards);
  writeJSON(assetStorage, KEY.sprays, index.sprays);
  writeJSON(assetStorage, KEY.titles, index.playerTitles);
  writeJSON(assetStorage, KEY.ranks, index.rankTiers);
  writeJSON(assetStorage, KEY.seasons, index.seasons);
  writeJSON(assetStorage, KEY.maps, index.mapsByUrl);
  writeJSON(assetStorage, KEY.agents, index.agents);
  writeJSON(assetStorage, KEY.contracts, index.contracts);
  writeJSON(assetStorage, KEY.missions, index.missions);
  // Ghi meta cuối cùng: nếu app bị tắt giữa chừng, lần sau sẽ tải lại.
  writeJSON(assetStorage, KEY.meta, meta);

  memoryIndex = index;
  return index;
}

/**
 * Offline-first: trả cache ngay nếu phiên bản game không đổi; chỉ tải lại khi có patch mới
 * hoặc `force = true`. Nếu mất mạng mà đã có cache thì dùng cache.
 */
export function syncAssets(force = false): Promise<AssetIndex> {
  if (inflight) return inflight;
  inflight = (async () => {
    const cached = loadCachedIndex();
    // Đổi ngôn ngữ → tải lại dữ liệu (vẫn hiển thị cache cũ trong lúc tải).
    const sameLanguage = (cached?.meta.language ?? 'vi-VN') === API_LANGUAGE[getLang()];
    if (cached && !force && sameLanguage) {
      try {
        const version = await valorantApi.getVersion();
        if (version.version === cached.meta.gameVersion) return cached;
      } catch {
        return cached;
      }
    }
    try {
      return await downloadAndIndex();
    } catch (err) {
      if (cached && !force) return cached; // mất mạng: giữ cache dù khác ngôn ngữ
      throw err;
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export function clearAssetCache(): void {
  assetStorage.clearAll();
  memoryIndex = null;
}

export const ASSET_QUERY_KEY = ['asset-index'] as const;

/** Hook dùng trong UI: hiển thị cache tức thì, kiểm tra patch mới ở nền. */
export function useAssetIndex() {
  const cached = loadCachedIndex();
  return useQuery({
    queryKey: ASSET_QUERY_KEY,
    queryFn: () => syncAssets(),
    initialData: cached ?? undefined,
    initialDataUpdatedAt: cached?.meta.syncedAt,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: Infinity,
  });
}

// ---------- Tra cứu (dùng cho Storefront ở Phase 3) ----------

function requireIndex(): AssetIndex | null {
  return memoryIndex ?? loadCachedIndex();
}

/** Tra skin theo UUID cấp 1 (đúng định dạng Storefront). */
export function getSkinByLevelUuid(levelUuid: string): IndexedSkin | undefined {
  return requireIndex()?.skinsByLevel[levelUuid];
}

/** Tra skin theo UUID cấp 1 hoặc UUID skin gốc. */
export function getSkin(uuid: string): IndexedSkin | undefined {
  const index = requireIndex();
  if (!index) return undefined;
  const levelUuid = index.levelUuidBySkinUuid[uuid] ?? uuid;
  return index.skinsByLevel[levelUuid];
}

export function getBundle(uuid: string): Bundle | undefined {
  return requireIndex()?.bundles[uuid];
}

export function getContentTier(uuid: string | null | undefined): ContentTier | undefined {
  return uuid ? requireIndex()?.contentTiers[uuid] : undefined;
}

/** Ánh xạ một phần thưởng trong Storefront (ItemTypeID + ItemID) sang dữ liệu đầy đủ. */
export function resolveAccessory(itemTypeId: string, itemId: string): AccessoryAsset | undefined {
  const index = requireIndex();
  if (!index) return undefined;
  switch (itemTypeId) {
    case ITEM_TYPE.BUDDY_LEVEL: {
      const data = index.buddiesByLevel[itemId];
      return data && { kind: 'buddy', data };
    }
    case ITEM_TYPE.PLAYER_CARD: {
      const data = index.playerCards[itemId];
      return data && { kind: 'playercard', data };
    }
    case ITEM_TYPE.SPRAY: {
      const data = index.sprays[itemId];
      return data && { kind: 'spray', data };
    }
    case ITEM_TYPE.PLAYER_TITLE: {
      const data = index.playerTitles[itemId];
      return data && { kind: 'playertitle', data };
    }
    default:
      return undefined;
  }
}

/** ClientVersion đã cache — dùng làm header X-Riot-ClientVersion ở Phase 2. */
export function getCachedRiotClientVersion(): string | undefined {
  return requireIndex()?.meta.riotClientVersion;
}

/** Hiển thị chung cho mọi vật phẩm Storefront (skin, buddy, thẻ, spray, danh hiệu). */
export function resolveItemDisplay(itemTypeId: string, itemId: string): ItemDisplay {
  if (itemTypeId === ITEM_TYPE.SKIN_LEVEL) {
    const skin = getSkinByLevelUuid(itemId);
    if (skin) {
      return {
        kind: 'skin',
        name: skin.displayName,
        image: skin.levels[0]?.displayIcon ?? skin.displayIcon,
        skinLevelUuid: itemId,
        contentTierUuid: skin.contentTierUuid,
      };
    }
  }
  const accessory = resolveAccessory(itemTypeId, itemId);
  switch (accessory?.kind) {
    case 'buddy':
      return { kind: 'buddy', name: accessory.data.displayName, image: accessory.data.displayIcon };
    case 'playercard':
      return { kind: 'playercard', name: accessory.data.displayName, image: accessory.data.largeArt ?? accessory.data.displayIcon };
    case 'spray':
      return {
        kind: 'spray',
        name: accessory.data.displayName,
        image: accessory.data.fullTransparentIcon ?? accessory.data.displayIcon,
      };
    case 'playertitle':
      return {
        kind: 'playertitle',
        name: accessory.data.titleText ?? accessory.data.displayName ?? translate('Danh hiệu'),
        image: null,
      };
    default:
      return { kind: 'unknown', name: translate('Vật phẩm không xác định'), image: null };
  }
}

export function getRankTier(tier: number): RankTier | undefined {
  return requireIndex()?.rankTiers[tier];
}

/** Act đang diễn ra (dùng để đọc số trận thắng trong MMR). */
export function getCurrentActUuid(now = Date.now()): string | undefined {
  return requireIndex()?.seasons.find(
    (s) =>
      s.type === 'EAresSeasonType::Act' &&
      Date.parse(s.startTime) <= now &&
      now < Date.parse(s.endTime),
  )?.uuid;
}
