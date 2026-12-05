/** Official VALORANT currency UUIDs (used in Wallet & Storefront). */
export const CURRENCY = {
  VP: '85ad13f7-3d1b-5128-9eb2-7cd8ee0b5741',
  RP: 'e59aa87c-4cbf-517a-5983-6e81511be9b7',
  KC: '85ca954a-41f2-ce94-9b45-8ca3dd39a00d',
} as const;

export type CurrencyKey = keyof typeof CURRENCY;
export type CurrencyUuid = (typeof CURRENCY)[CurrencyKey];

export const CURRENCY_LABEL: Record<CurrencyKey, string> = {
  VP: 'VALORANT Points',
  RP: 'Radianite',
  KC: 'Kingdom Credits',
};

/** Item type UUIDs (ItemTypeID) in Riot's Storefront / Entitlements. */
export const ITEM_TYPE = {
  SKIN_LEVEL: 'e7c63390-eda7-46e0-bb7a-a6abdacd2433',
  SKIN_CHROMA: '3ad1b2b2-acdb-4524-852f-954a76ddae0a',
  BUDDY_LEVEL: 'dd3bf334-87f3-40bd-b043-682a57a8dc3a',
  SPRAY: 'd5f120f8-ff8c-4aac-92ea-f2b5acbe9475',
  PLAYER_CARD: '3f296c07-64c3-494c-923b-fe692a4fa1bd',
  PLAYER_TITLE: 'de7caa6b-adf7-4588-bbd1-143831e786c6',
  CURRENCY: 'ea6fcd2e-8373-4137-b1c0-b458947aa86d',
} as const;

/**
 * Content Tiers (rarity tiers) — fixed UUIDs from valorant-api.com/v1/contenttiers.
 * Colors used in the UI (stronger than the original highlightColor, which has low alpha).
 */
export const CONTENT_TIER = {
  SELECT: { uuid: '12683d76-48d7-84a3-4e09-6985794f0445', name: 'Select', rank: 0, color: '#5A9FE2' },
  DELUXE: { uuid: '0cebb8be-46d7-c12a-d306-e9907bfc5a25', name: 'Deluxe', rank: 1, color: '#009587' },
  PREMIUM: { uuid: '60bca009-4182-7998-dee7-b8a2558dc369', name: 'Premium', rank: 2, color: '#D1548D' },
  EXCLUSIVE: { uuid: 'e046854e-406c-37f4-6607-19a9ba8426fc', name: 'Exclusive', rank: 3, color: '#F5955B' },
  ULTRA: { uuid: '411e4a55-4e59-7757-41f0-86a53f101bb5', name: 'Ultra', rank: 4, color: '#FAD663' },
} as const;

/** valorant-api's "Standard" theme: every default skin (including knives) belongs to this theme. */
export const STANDARD_THEME_UUID = '5a629df4-4765-0214-bd40-fbb96542941f';

/** Default gun skin (case-insensitive name match, or belongs to the Standard theme). */
export function isDefaultSkin(skinId: string, defaultSkinUuid: string | undefined, themeUuid: string | null | undefined): boolean {
  return skinId.toLowerCase() === defaultSkinUuid?.toLowerCase() || themeUuid === STANDARD_THEME_UUID;
}

export type ContentTierKey = keyof typeof CONTENT_TIER;

const TIER_BY_UUID: Record<string, (typeof CONTENT_TIER)[ContentTierKey]> = Object.fromEntries(
  Object.values(CONTENT_TIER).map((t) => [t.uuid, t]),
);

export function getTierMeta(contentTierUuid: string | null | undefined) {
  return contentTierUuid ? TIER_BY_UUID[contentTierUuid] : undefined;
}
