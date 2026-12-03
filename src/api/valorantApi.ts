import { create, isAxiosError } from 'axios';

import { API_LANGUAGE, getLang, translate } from '@/i18n';
import type {
  ApiResponse,
  Buddy,
  Bundle,
  Agent,
  CompetitiveTierTable,
  ContentTier,
  ContractDefinition,
  GameMap,
  MissionDefinition,
  PlayerCard,
  PlayerTitle,
  Season,
  Spray,
  VersionInfo,
  Weapon,
} from '@/types/valorant';

/** Ngôn ngữ dữ liệu theo cài đặt của người dùng (vi-VN / en-US). */
const language = () => API_LANGUAGE[getLang()];

const http = create({
  baseURL: 'https://valorant-api.com/v1',
  timeout: 60_000,
});

async function get<T>(path: string, localized = true): Promise<T> {
  const res = await http.get<ApiResponse<T>>(path, {
    params: localized ? { language: language() } : undefined,
  });
  return res.data.data;
}

// Các hàm pick* loại bỏ trường thừa (assetPath, weaponStats...) để giảm dung lượng cache.

function pickWeapon(w: Weapon): Weapon {
  return {
    uuid: w.uuid,
    displayName: w.displayName,
    category: w.category,
    defaultSkinUuid: w.defaultSkinUuid,
    displayIcon: w.displayIcon,
    shopData: w.shopData
      ? { cost: w.shopData.cost, category: w.shopData.category, categoryText: w.shopData.categoryText }
      : null,
    skins: w.skins.map((s) => ({
      uuid: s.uuid,
      displayName: s.displayName,
      themeUuid: s.themeUuid,
      contentTierUuid: s.contentTierUuid,
      displayIcon: s.displayIcon,
      wallpaper: s.wallpaper,
      chromas: s.chromas.map((c) => ({
        uuid: c.uuid,
        displayName: c.displayName,
        displayIcon: c.displayIcon,
        fullRender: c.fullRender,
        swatch: c.swatch,
        streamedVideo: c.streamedVideo,
      })),
      levels: s.levels.map((l) => ({
        uuid: l.uuid,
        displayName: l.displayName,
        levelItem: l.levelItem,
        displayIcon: l.displayIcon,
        streamedVideo: l.streamedVideo,
      })),
    })),
  };
}

export const valorantApi = {
  /** Phiên bản game hiện tại — dùng `riotClientVersion` cho header X-Riot-ClientVersion. */
  getVersion: () => get<VersionInfo>('/version', false),

  /**
   * Toàn bộ súng kèm skin. Endpoint này chứa đúng dữ liệu của /v1/weapons/skins
   * nhưng có thêm thông tin súng, giúp lọc Arsenal mà không phải tải hai lần.
   */
  getWeapons: async () => (await get<Weapon[]>('/weapons')).map(pickWeapon),

  getBundles: async () =>
    (await get<Bundle[]>('/bundles')).map<Bundle>((b) => ({
      uuid: b.uuid,
      displayName: b.displayName,
      displayNameSubText: b.displayNameSubText,
      description: b.description,
      extraDescription: b.extraDescription,
      promoDescription: b.promoDescription,
      displayIcon: b.displayIcon,
      displayIcon2: b.displayIcon2,
      verticalPromoImage: b.verticalPromoImage,
    })),

  /** Một bundle theo UUID — dùng khi bundle mới chưa có trong bộ dữ liệu đã lưu. Null nếu chưa có (404). */
  getBundleById: async (uuid: string): Promise<Bundle | null> => {
    try {
      return await get<Bundle>(`/bundles/${uuid}`);
    } catch (err) {
      // Chỉ 404 mới là "chưa có dữ liệu"; lỗi mạng / timeout ném tiếp để truy vấn tự thử lại
      // (trả null ở đây sẽ bị lưu như dữ liệu thật suốt 6 giờ).
      if (isAxiosError(err) && err.response?.status === 404) return null;
      throw err;
    }
  },

  /** Tên các chủ đề skin (Prime, Reaver...) — dùng cho màn Bộ sưu tập theo chủ đề. */
  getThemes: async () =>
    (await get<{ uuid: string; displayName: string }[]>('/themes')).map((t) => ({
      uuid: t.uuid,
      displayName: t.displayName,
    })),

  getContentTiers: () => get<ContentTier[]>('/contenttiers'),

  getBuddies: async () =>
    (await get<Buddy[]>('/buddies')).map<Buddy>((b) => ({
      uuid: b.uuid,
      displayName: b.displayName,
      isHiddenIfNotOwned: b.isHiddenIfNotOwned,
      themeUuid: b.themeUuid,
      displayIcon: b.displayIcon,
      levels: b.levels.map((l) => ({
        uuid: l.uuid,
        charmLevel: l.charmLevel,
        displayName: l.displayName,
        displayIcon: l.displayIcon,
      })),
    })),

  getPlayerCards: async () =>
    (await get<PlayerCard[]>('/playercards')).map<PlayerCard>((c) => ({
      uuid: c.uuid,
      displayName: c.displayName,
      isHiddenIfNotOwned: c.isHiddenIfNotOwned,
      themeUuid: c.themeUuid,
      displayIcon: c.displayIcon,
      smallArt: c.smallArt,
      wideArt: c.wideArt,
      largeArt: c.largeArt,
    })),

  getSprays: async () =>
    (await get<Spray[]>('/sprays')).map<Spray>((s) => ({
      uuid: s.uuid,
      displayName: s.displayName,
      category: s.category,
      themeUuid: s.themeUuid,
      displayIcon: s.displayIcon,
      fullIcon: s.fullIcon,
      fullTransparentIcon: s.fullTransparentIcon,
      animationPng: s.animationPng,
      animationGif: s.animationGif,
    })),

  getPlayerTitles: async () =>
    (await get<PlayerTitle[]>('/playertitles')).map<PlayerTitle>((t) => ({
      uuid: t.uuid,
      displayName: t.displayName,
      titleText: t.titleText,
      isHiddenIfNotOwned: t.isHiddenIfNotOwned,
    })),

  /** Bảng rank mới nhất (phần tử cuối của /v1/competitivetiers). */
  getLatestCompetitiveTiers: async () => {
    const tables = await get<CompetitiveTierTable[]>('/competitivetiers');
    const latest = tables[tables.length - 1];
    if (!latest) throw new Error(translate('Không có dữ liệu rank.'));
    return latest.tiers.map((t) => ({
      tier: t.tier,
      tierName: t.tierName,
      divisionName: t.divisionName,
      color: t.color,
      smallIcon: t.smallIcon,
      largeIcon: t.largeIcon,
    }));
  },

  getSeasons: async () =>
    (await get<Season[]>('/seasons')).map<Season>((s) => ({
      uuid: s.uuid,
      displayName: s.displayName,
      type: s.type,
      startTime: s.startTime,
      endTime: s.endTime,
    })),

  getMaps: async () =>
    (await get<GameMap[]>('/maps')).map<GameMap>((m) => ({
      uuid: m.uuid,
      displayName: m.displayName,
      mapUrl: m.mapUrl,
      listViewIcon: m.listViewIcon,
      splash: m.splash,
    })),

  getAgents: async () => {
    const res = await http.get<ApiResponse<(Agent & { role: { displayName: string } | null })[]>>('/agents', {
      params: { language: language(), isPlayableCharacter: true },
    });
    return res.data.data.map<Agent>((a) => ({
      uuid: a.uuid,
      displayName: a.displayName,
      displayIconSmall: a.displayIconSmall,
      role: a.role?.displayName ?? null,
    }));
  },

  getContracts: async () => {
    type RawContract = {
      uuid: string;
      displayName: string;
      displayIcon: string | null;
      content: {
        relationType: string | null;
        relationUuid: string | null;
        chapters: { isEpilogue: boolean; levels: { xp: number }[] }[];
      };
    };
    return (await get<RawContract[]>('/contracts')).map<ContractDefinition>((c) => ({
      uuid: c.uuid,
      displayName: c.displayName,
      displayIcon: c.displayIcon,
      relationType: c.content.relationType,
      relationUuid: c.content.relationUuid,
      levelXp: c.content.chapters.filter((ch) => !ch.isEpilogue).flatMap((ch) => ch.levels.map((l) => l.xp)),
    }));
  },

  getMissions: async () =>
    (await get<MissionDefinition[]>('/missions')).map<MissionDefinition>((m) => ({
      uuid: m.uuid,
      title: m.title,
      type: m.type,
      xpGrant: m.xpGrant,
      progressToComplete: m.progressToComplete,
    })),
};
