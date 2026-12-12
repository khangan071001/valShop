/**
 * VP top-up packs via ZaloPay on VNG's official site (shop.vnggames.com/vn/game/valorant).
 * Checked on 01/12/2026. Update this table if VNG changes prices.
 */
export const ZALOPAY_VP_PACKS = [
  { vp: 52, vnd: 10_000 },
  { vp: 110, vnd: 20_000 },
  { vp: 275, vnd: 50_000 },
  { vp: 610, vnd: 100_000 },
  { vp: 1220, vnd: 200_000 },
  { vp: 3040, vnd: 500_000 },
  { vp: 6550, vnd: 1_000_000 },
  { vp: 13250, vnd: 2_000_000 },
] as const;

export interface TopUpPlan {
  /** Total amount to pay (VND). */
  vnd: number;
  /** Total VP received (≥ the VP needed). */
  vp: number;
  /** Packs to buy, largest first. */
  packs: { vp: number; vnd: number; count: number }[];
}

const cache = new Map<number, TopUpPlan>();

/**
 * Cheapest pack combination to get at least `needVp` VP (dynamic programming, no limit on packs of each kind).
 * On equal price, prefer fewer packs, then more VP.
 */
export function cheapestTopUp(needVp: number): TopUpPlan | null {
  const need = Math.ceil(needVp);
  if (need <= 0) return null;
  const hit = cache.get(need);
  if (hit) return hit;

  // Very large VP amounts (valuing a whole skin collection): most of it is certainly the largest pack (best VP/price ratio) →
  // take the large packs first, only run dynamic programming on the remainder < ~53k VP (avoids millions of loop iterations on the JS thread).
  const big = ZALOPAY_VP_PACKS[ZALOPAY_VP_PACKS.length - 1];
  if (need > BULK_FROM) {
    const k = Math.floor((need - BULK_FROM) / big.vp) + 1;
    const rest = cheapestTopUpExact(need - k * big.vp);
    if (!rest) return null;
    const packs = rest.packs.map((p) => (p.vp === big.vp ? { ...p, count: p.count + k } : p));
    if (!packs.some((p) => p.vp === big.vp)) packs.unshift({ ...big, count: k });
    const plan: TopUpPlan = { vnd: rest.vnd + k * big.vnd, vp: rest.vp + k * big.vp, packs };
    cache.set(need, plan);
    return plan;
  }
  return cheapestTopUpExact(need);
}

/** From this threshold up, take the largest packs first (the remainder left for dynamic programming: 26,750–40,000 VP). */
const BULK_FROM = 40_000;
const MAX_PACK_VP = ZALOPAY_VP_PACKS[ZALOPAY_VP_PACKS.length - 1].vp;
const MAX_DP_LIMIT = BULK_FROM + MAX_PACK_VP;

/** Shared DP table built lazily ONCE for all VP queries up to MAX_DP_LIMIT (~53k entries, < 2ms once). */
let dpTable: { cost: Float64Array; from: Int8Array; count: Int32Array } | null = null;

function getDpTable() {
  if (dpTable) return dpTable;
  const cost = new Float64Array(MAX_DP_LIMIT + 1).fill(Infinity);
  const from = new Int8Array(MAX_DP_LIMIT + 1).fill(-1);
  const count = new Int32Array(MAX_DP_LIMIT + 1);
  cost[0] = 0;
  for (let v = 1; v <= MAX_DP_LIMIT; v++) {
    for (let i = 0; i < ZALOPAY_VP_PACKS.length; i++) {
      const p = ZALOPAY_VP_PACKS[i];
      if (p.vp > v || cost[v - p.vp] === Infinity) continue;
      const c = cost[v - p.vp] + p.vnd;
      const n = count[v - p.vp] + 1;
      if (c < cost[v] || (c === cost[v] && n < count[v])) {
        cost[v] = c;
        count[v] = n;
        from[v] = i;
      }
    }
  }
  dpTable = { cost, from, count };
  return dpTable;
}

function cheapestTopUpExact(need: number): TopUpPlan | null {
  const hit = cache.get(need);
  if (hit) return hit;

  const { cost, from, count } = getDpTable();
  const limit = Math.min(MAX_DP_LIMIT, need + MAX_PACK_VP);

  let best = -1;
  for (let v = need; v <= limit; v++) {
    if (cost[v] === Infinity) continue;
    if (
      best === -1 ||
      cost[v] < cost[best] ||
      (cost[v] === cost[best] && (count[v] < count[best] || (count[v] === count[best] && v > best)))
    ) {
      best = v;
    }
  }
  if (best === -1) return null;

  const counts = new Map<number, number>();
  for (let v = best; v > 0; v -= ZALOPAY_VP_PACKS[from[v]].vp) counts.set(from[v], (counts.get(from[v]) ?? 0) + 1);
  const plan: TopUpPlan = {
    vnd: cost[best],
    vp: best,
    packs: [...counts.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([i, count]) => ({ ...ZALOPAY_VP_PACKS[i], count })),
  };
  cache.set(need, plan);
  return plan;
}
