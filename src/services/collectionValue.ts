import { CONTENT_TIER } from '@/constants/currencies';
import { cheapestTopUp } from '@/constants/vpPacks';
import type { AssetIndex } from '@/services/assetMapper';
import { readHistory } from '@/services/shopHistory';
import { getAccounts } from '@/store/useAuthStore';

/**
 * Giá niêm yết phổ biến theo bậc (VP). Riot đã tắt API bảng giá nên đây là ước tính;
 * skin từng xuất hiện trong shop của bạn thì dùng đúng giá đã thấy.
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

/** Giá niêm yết ước tính theo bậc (VP); null nếu skin không bán bằng VP (mặc định / Battle Pass). */
export function estimateSkinPrice(contentTierUuid: string | null | undefined, weaponCategory: string): number | null {
  if (!contentTierUuid) return null;
  return (weaponCategory === 'Melee' ? MELEE_PRICE : GUN_PRICE)[contentTierUuid] ?? null;
}

/** Giá thật đã thấy trong shop hằng ngày của mọi tài khoản trên máy (levelUuid → VP). */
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
  /** Số skin dùng giá thật từ lịch sử shop. */
  exact: number;
  byTier: Map<string, { count: number; vp: number }>;
  /** Mọi skin trả phí đã sở hữu, đắt nhất trước. */
  items: ValuedSkin[];
  /** Tiền nạp ZaloPay tương đương (VND). */
  money: number;
}

/** Định giá kho skin: chỉ skin trả phí (có bậc); bỏ skin mặc định / Battle Pass / hợp đồng. */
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
