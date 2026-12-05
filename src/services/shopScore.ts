/**
 * "Today's shop score" (Pro) — a 0–10 score JUST FOR FUN, comparing today's shop with your own shop history.
 * Not a probability: Riot doesn't disclose how shop skins are chosen. Every component is shown clearly to the user.
 */
export interface ShopScoreInput {
  /** VP prices of today's skins. */
  prices: number[];
  /** Tier of each skin (CONTENT_TIER.rank: 0 Select … 4 Ultra). */
  tierRanks: number[];
  /** Number of today's skins in the Wishlist. */
  wished: number;
  /** Number of skins with a "first time seen" / "back after a long time" badge. */
  rare: number;
  /** Total shop prices of PREVIOUS DAYS (excluding today). */
  pastTotals: number[];
}

export interface ShopScore {
  score: number;
  /** % of previous shops with a lower total price than today (null if there are fewer than 7 days of history). */
  percentile: number | null;
  parts: { key: 'value' | 'tier' | 'wish' | 'rare'; points: number; max: number }[];
}

export const MIN_HISTORY_FOR_PERCENTILE = 7;

export function computeShopScore(input: ShopScoreInput): ShopScore {
  const total = input.prices.reduce((s, p) => s + p, 0);
  let percentile: number | null = null;
  let valuePts: number;
  if (input.pastTotals.length >= MIN_HISTORY_FOR_PERCENTILE) {
    const lower = input.pastTotals.filter((x) => x < total).length;
    const equal = input.pastTotals.filter((x) => x === total).length;
    percentile = Math.round(((lower + equal / 2) / input.pastTotals.length) * 100);
    valuePts = (percentile / 100) * 4;
  } else {
    // Not enough history: compare against the theoretical ceiling (4 Ultra skins ≈ 9,900 VP).
    valuePts = Math.min(1, total / 9900) * 4;
  }
  const premium = input.tierRanks.filter((r) => r >= 3).length;
  const tierPts = Math.min(2, premium * 0.75);
  const wishPts = Math.min(2, input.wished * 2);
  const rarePts = Math.min(2, input.rare);
  const parts: ShopScore['parts'] = [
    { key: 'value', points: valuePts, max: 4 },
    { key: 'tier', points: tierPts, max: 2 },
    { key: 'wish', points: wishPts, max: 2 },
    { key: 'rare', points: rarePts, max: 2 },
  ];
  const score = Math.round(parts.reduce((s, p) => s + p.points, 0) * 10) / 10;
  return { score: Math.min(10, score), percentile, parts };
}
