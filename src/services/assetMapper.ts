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

/** Bump this when the cache format changes to force a full re-download. */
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
  /** E.g. "13.10.00.5893614" */
  gameVersion: string;
  /** Value for the X-Riot-ClientVersion header */
  riotClientVersion: string;
  /** Language of the data (vi-VN / en-US). */
  language?: string;
  syncedAt: number;
}

export interface AssetIndex {
  meta: AssetMeta;
  /** key = skin.levels[0].uuid (the exact UUID Riot's Storefront returns) */
  skinsByLevel: Record<string, IndexedSkin>;
  /** key = base skin.uuid -> levels[0].uuid */
  levelUuidBySkinUuid: Record<string, string>;
  weapons: WeaponSummary[];
  bundles: Record<string, Bundle>;
  contentTiers: Record<string, ContentTier>;
  /** key = buddy.levels[0].uuid */
  buddiesByLevel: Record<string, Buddy>;
  playerCards: Record<string, PlayerCard>;
  sprays: Record<string, Spray>;
  playerTitles: Record<string, PlayerTitle>;
  /** key = tier number (0–27) in the latest rank table */
  rankTiers: Record<number, RankTier>;
  seasons: Season[];
  /** key = mapUrl (matches matchInfo.mapId) */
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
 * "Lazy" index: each table (skins ~3.6MB, buddies, cards, missions...) is only JSON.parsed
 * on first access and then kept in memory. App startup doesn't have to parse ~5MB at once —
 * each table is parsed only when a screen needs it.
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

/** Read the index from MMKV (sync, only checks keys — doesn't parse data yet). Null if the cache is missing / has the wrong schema. */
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
  // The language of THIS download (every request below is sent right away with it) — don't re-read it after `await`,
  // since the user may switch language midway → Vietnamese data would be labeled English and never re-downloaded.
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

  // Index skins by levels[0].uuid — required to match the Storefront.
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

  // Riot also sells buddies by their level-1 UUID.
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
  // Write meta last: if the app is killed midway, it will re-download next time.
  writeJSON(assetStorage, KEY.meta, meta);

  memoryIndex = index;
  return index;
}

/**
 * Offline-first: return the cache immediately if the game version is unchanged; only re-download on a new patch
 * or `force = true`. If offline and a cache exists, use the cache.
 */
export function syncAssets(force = false): Promise<AssetIndex> {
  const lang = API_LANGUAGE[getLang()];
  if (inflight) {
    if (inflightLang === lang) return inflight;
    // Language changed during a download: wait for the old one to finish, then re-download in the new language.
    return inflight.catch(() => undefined).then(() => syncAssets(force));
  }
  inflightLang = lang;
  inflight = (async () => {
    const cached = loadCachedIndex();
    // Language changed → re-download data (the old cache is still shown meanwhile).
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
      if (cached && !force) return cached; // offline: keep the cache even if the language differs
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

const FORCED_RESYNC_KEY = 'forcedResyncAt';
const FORCED_RESYNC_MIN_MS = 6 * 60 * 60 * 1000;

/**
 * Forced re-download of all game data (several MB) because some item (new skin / bundle) is not in the
 * data yet — at most once every 6 hours per item, remembered across app restarts. A brand-new skin can stay
 * missing on valorant-api for a day after a patch; without this every launch would re-download everything.
 */
export function resyncForMissingItem(id: string): Promise<AssetIndex> | null {
  const seen = readJSON<Record<string, number>>(assetStorage, FORCED_RESYNC_KEY) ?? {};
  const now = Date.now();
  if (now - (seen[id] ?? 0) < FORCED_RESYNC_MIN_MS) return null;
  // Keep the map small: drop entries older than a week.
  const next: Record<string, number> = { [id]: now };
  for (const [k, t] of Object.entries(seen)) if (now - t < 7 * 86_400_000 && k !== id) next[k] = t;
  writeJSON(assetStorage, FORCED_RESYNC_KEY, next);
  return syncAssets(true);
}

/** UI hook: shows the cache instantly, checks for a new patch in the background. */
export function useAssetIndex() {
  const cached = loadCachedIndex();
  return useQuery({
    queryKey: ASSET_QUERY_KEY,
    queryFn: () => syncAssets(),
    initialData: cached ?? undefined,
    initialDataUpdatedAt: cached?.meta.syncedAt,
    staleTime: 6 * 60 * 60 * 1000,
    gcTime: Infinity,
    // Don't deep-compare ~5MB of data on every update (and don't force-parse every lazy table of the old index).
    structuralSharing: false,
  });
}

// ---------- Lookups (used by the Storefront in Phase 3) ----------

export function requireIndex(): AssetIndex | null {
  return memoryIndex ?? loadCachedIndex();
}

/** Look up a skin by its level-1 UUID (the Storefront format). */
// Lookup functions take an optional `index`. Components should pass `useAssetIndex().data` so the React Compiler
// knows to recompute when game data finishes loading or the language changes (avoids stale / "unknown" names).
type IndexArg = AssetIndex | null | undefined;

export function getSkinByLevelUuid(levelUuid: string, index: IndexArg = requireIndex()): IndexedSkin | undefined {
  return index?.skinsByLevel[levelUuid];
}

/** Look up a skin by its level-1 UUID or base skin UUID. */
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

/** Map a Storefront reward (ItemTypeID + ItemID) to its full data. */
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

/** Cached ClientVersion — used as the X-Riot-ClientVersion header in Phase 2. */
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

/** Common display data for any Storefront item (skin, buddy, card, spray, title). */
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
      // New item not yet on valorant-api: at least show the item type.
      return { kind: 'unknown', name: translate(UNKNOWN_NAME_BY_TYPE[itemTypeId] ?? 'Vật phẩm không xác định'), image: null };
  }
}

export function getRankTier(tier: number, index: IndexArg = requireIndex()): RankTier | undefined {
  return index?.rankTiers[tier];
}

/** The current Act (used to read the win count from MMR). */
export function getCurrentActUuid(now = Date.now(), index: IndexArg = requireIndex()): string | undefined {
  return index?.seasons.find(
    (s) =>
      s.type === 'EAresSeasonType::Act' &&
      Date.parse(s.startTime) <= now &&
      now < Date.parse(s.endTime),
  )?.uuid;
}
