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
let inflightLang: string | null = null;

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

/**
 * Chỉ mục "lười": mỗi bảng (skin ~3,6MB, buddy, thẻ, nhiệm vụ...) chỉ được JSON.parse
 * ở lần truy cập đầu tiên rồi giữ trong bộ nhớ. Khởi động app không phải parse ~5MB một lúc —
 * màn hình nào cần bảng nào thì mới parse bảng đó.
 */
function createLazyIndex(meta: AssetMeta): AssetIndex {
  const cache = new Map<string, unknown>();
  const lazy = <T>(key: string, fallback: () => T, build?: (raw: T) => T) => ({
    enumerable: true,
    get(): T {
      if (!cache.has(key)) {
        const raw = readJSON<T>(assetStorage, key) ?? fallback();
        cache.set(key, build ? build(raw) : raw);
      }
      return cache.get(key) as T;
    },
  });

  const index = { meta } as AssetIndex;
  Object.defineProperties(index, {
    skinsByLevel: lazy<Record<string, IndexedSkin>>(KEY.skins, () => ({})),
    levelUuidBySkinUuid: {
      enumerable: true,
      get(): Record<string, string> {
        if (!cache.has('levelUuidBySkinUuid')) {
          cache.set('levelUuidBySkinUuid', buildLevelUuidBySkinUuid(index.skinsByLevel));
        }
        return cache.get('levelUuidBySkinUuid') as Record<string, string>;
      },
    },
    weapons: lazy<WeaponSummary[]>(KEY.weapons, () => []),
    bundles: lazy<Record<string, Bundle>>(KEY.bundles, () => ({})),
    contentTiers: lazy<Record<string, ContentTier>>(KEY.tiers, () => ({})),
    buddiesByLevel: lazy<Record<string, Buddy>>(KEY.buddies, () => ({})),
    playerCards: lazy<Record<string, PlayerCard>>(KEY.cards, () => ({})),
    sprays: lazy<Record<string, Spray>>(KEY.sprays, () => ({})),
    playerTitles: lazy<Record<string, PlayerTitle>>(KEY.titles, () => ({})),
    rankTiers: lazy<Record<number, RankTier>>(KEY.ranks, () => ({})),
    seasons: lazy<Season[]>(KEY.seasons, () => []),
    mapsByUrl: lazy<Record<string, GameMap>>(KEY.maps, () => ({})),
    agents: lazy<Record<string, Agent>>(KEY.agents, () => ({})),
    contracts: lazy<Record<string, ContractDefinition>>(KEY.contracts, () => ({})),
    missions: lazy<Record<string, MissionDefinition>>(KEY.missions, () => ({})),
  });
  return index;
}

/** Đọc chỉ mục từ MMKV (đồng bộ, chỉ kiểm tra khóa — chưa parse dữ liệu). Null nếu cache thiếu / sai schema. */
export function loadCachedIndex(): AssetIndex | null {
  if (memoryIndex) return memoryIndex;
  const meta = readJSON<AssetMeta>(assetStorage, KEY.meta);
  if (!meta || meta.schema !== SCHEMA_VERSION) return null;
  const dataKeys = Object.values(KEY).filter((k) => k !== KEY.meta);
  if (dataKeys.some((k) => !assetStorage.contains(k))) return null;

  memoryIndex = createLazyIndex(meta);
  return memoryIndex;
}

async function downloadAndIndex(): Promise<AssetIndex> {
  // Ngôn ngữ của CHÍNH lần tải này (mọi request bên dưới gửi đi ngay với ngôn ngữ này) — không đọc lại sau `await`,
  // vì người dùng có thể đổi ngôn ngữ giữa chừng → dữ liệu tiếng Việt bị gắn nhãn tiếng Anh và không bao giờ tải lại.
  const language = API_LANGUAGE[getLang()];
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
    language,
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
  const lang = API_LANGUAGE[getLang()];
  if (inflight) {
    if (inflightLang === lang) return inflight;
    // Đổi ngôn ngữ trong lúc đang tải: đợi lần tải cũ xong rồi tải lại theo ngôn ngữ mới.
    return inflight.catch(() => undefined).then(() => syncAssets(force));
  }
  inflightLang = lang;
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
    // Không so sánh sâu ~5MB dữ liệu mỗi lần cập nhật (và không ép parse mọi bảng lười của index cũ).
    structuralSharing: false,
  });
}

// ---------- Tra cứu (dùng cho Storefront ở Phase 3) ----------

export function requireIndex(): AssetIndex | null {
  return memoryIndex ?? loadCachedIndex();
}

/** Tra skin theo UUID cấp 1 (đúng định dạng Storefront). */
// Các hàm tra cứu nhận `index` (tùy chọn). Component nên truyền `useAssetIndex().data` để React Compiler
// biết phải tính lại khi dữ liệu game vừa tải xong hoặc đổi ngôn ngữ (tránh hiện tên cũ / "không xác định").
type IndexArg = AssetIndex | null | undefined;

export function getSkinByLevelUuid(levelUuid: string, index: IndexArg = requireIndex()): IndexedSkin | undefined {
  return index?.skinsByLevel[levelUuid];
}

/** Tra skin theo UUID cấp 1 hoặc UUID skin gốc. */
export function getSkin(uuid: string): IndexedSkin | undefined {
  const index = requireIndex();
  if (!index) return undefined;
  const levelUuid = index.levelUuidBySkinUuid[uuid] ?? uuid;
  return index.skinsByLevel[levelUuid];
}

export function getBundle(uuid: string, index: IndexArg = requireIndex()): Bundle | undefined {
  return index?.bundles[uuid];
}

export function getContentTier(uuid: string | null | undefined): ContentTier | undefined {
  return uuid ? requireIndex()?.contentTiers[uuid] : undefined;
}

/** Ánh xạ một phần thưởng trong Storefront (ItemTypeID + ItemID) sang dữ liệu đầy đủ. */
export function resolveAccessory(
  itemTypeId: string,
  itemId: string,
  index: IndexArg = requireIndex(),
): AccessoryAsset | undefined {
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

const UNKNOWN_NAME_BY_TYPE: Record<string, string> = {
  [ITEM_TYPE.SKIN_LEVEL]: 'Skin súng mới',
  [ITEM_TYPE.BUDDY_LEVEL]: 'Móc khóa mới',
  [ITEM_TYPE.PLAYER_CARD]: 'Thẻ người chơi mới',
  [ITEM_TYPE.SPRAY]: 'Hình xịt mới',
  [ITEM_TYPE.PLAYER_TITLE]: 'Danh hiệu mới',
};

/** Hiển thị chung cho mọi vật phẩm Storefront (skin, buddy, thẻ, spray, danh hiệu). */
export function resolveItemDisplay(
  itemTypeId: string,
  itemId: string,
  index: IndexArg = requireIndex(),
): ItemDisplay {
  if (itemTypeId === ITEM_TYPE.SKIN_LEVEL) {
    const skin = getSkinByLevelUuid(itemId, index);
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
  const accessory = resolveAccessory(itemTypeId, itemId, index);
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
      // Vật phẩm mới chưa có trên valorant-api: ít nhất cho biết loại vật phẩm.
      return { kind: 'unknown', name: translate(UNKNOWN_NAME_BY_TYPE[itemTypeId] ?? 'Vật phẩm không xác định'), image: null };
  }
}

export function getRankTier(tier: number, index: IndexArg = requireIndex()): RankTier | undefined {
  return index?.rankTiers[tier];
}

/** Act đang diễn ra (dùng để đọc số trận thắng trong MMR). */
export function getCurrentActUuid(now = Date.now(), index: IndexArg = requireIndex()): string | undefined {
  return index?.seasons.find(
    (s) =>
      s.type === 'EAresSeasonType::Act' &&
      Date.parse(s.startTime) <= now &&
      now < Date.parse(s.endTime),
  )?.uuid;
}
