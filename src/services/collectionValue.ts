import { CONTENT_TIER } from '@/constants/currencies';
import { cheapestTopUp } from '@/constants/vpPacks';
import type { AssetIndex } from '@/services/assetMapper';
import { readHistory } from '@/services/shopHistory';
import { getAccounts } from '@/store/useAuthStore';

/**
 * Common list prices by tier (VP). Riot disabled the price list API so these are estimates;
 * skins that have appeared in your shop use the exact price seen.
 */
const GUN_PRICE: Record<string, number> = {
  [CONTENT_TIER.SELECT.uuid]: 875,
  [CONTENT_TIER.DELUXE.uuid]: 1275,
  [CONTENT_TIER.PREMIUM.uuid]: 1775,
  [CONTENT_TIER.EXCLUSIVE.uuid]: 2175,
  [CONTENT_TIER.ULTRA.uuid]: 2475,
};
const MELEE_PRICE: Record<string, number> = {
  [CONTENT_TIER.SELECT.uuid]: 1750,
  [CONTENT_TIER.DELUXE.uuid]: 2550,
  [CONTENT_TIER.PREMIUM.uuid]: 3550,
  [CONTENT_TIER.EXCLUSIVE.uuid]: 4350,
  [CONTENT_TIER.ULTRA.uuid]: 4950,
};

/** Estimated list price by tier (VP); null if the skin isn't sold for VP (default / Battle Pass). */
export function estimateSkinPrice(contentTierUuid: string | null | undefined, weaponCategory: string): number | null {
  if (!contentTierUuid) return null;
  return (weaponCategory === 'Melee' ? MELEE_PRICE : GUN_PRICE)[contentTierUuid] ?? null;
}

/** Real prices seen in the daily shop of all accounts on the device (levelUuid → VP). */
function seenPrices(): Map<string, number> {
  const map = new Map<string, number>();
  for (const account of getAccounts()) {
    for (const snap of readHistory(account.puuid)) {
      for (const o of snap.offers) if (o.price > 0 && !map.has(o.levelUuid)) map.set(o.levelUuid, o.price);
    }
  }
  return map;
}

export interface ValuedSkin {
  levelUuid: string;
  name: string;
  image: string | null;
  vp: number;
  tierUuid: string;
}

export interface CollectionValue {
  total: number;
  count: number;
  /** Number of skins using real prices from shop history. */
  exact: number;
  byTier: Map<string, { count: number; vp: number }>;
  /** All owned paid skins, most expensive first. */
  items: ValuedSkin[];
  /** Equivalent ZaloPay top-up amount (VND). */
  money: number;
}

/** Value the skin collection: paid skins only (with a tier); skip default / Battle Pass / contract skins. */
export function computeCollectionValue(index: AssetIndex, ownedLevels: Set<string>): CollectionValue {
  const seen = seenPrices();
  const byTier = new Map<string, { count: number; vp: number }>();
  const items: ValuedSkin[] = [];
  let total = 0;
  let exact = 0;
  for (const levelUuid of ownedLevels) {
    const skin = index.skinsByLevel[levelUuid];
    if (!skin?.contentTierUuid) continue;
    const table = skin.weaponCategory === 'Melee' ? MELEE_PRICE : GUN_PRICE;
    const known = seen.get(levelUuid);
    const vp = known ?? table[skin.contentTierUuid];
    if (!vp) continue;
    if (known) exact++;
    total += vp;
    const tier = byTier.get(skin.contentTierUuid) ?? { count: 0, vp: 0 };
    tier.count++;
    tier.vp += vp;
    byTier.set(skin.contentTierUuid, tier);
    items.push({
      levelUuid,
      name: skin.displayName,
      image: skin.levels[0]?.displayIcon ?? skin.displayIcon,
      vp,
      tierUuid: skin.contentTierUuid,
    });
  }
  items.sort((a, b) => b.vp - a.vp);
  return { total, count: items.length, exact, byTier, items, money: cheapestTopUp(total)?.vnd ?? 0 };
}
