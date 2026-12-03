/**
 * Gói nạp VP qua ZaloPay trên trang chính thức của VNG (shop.vnggames.com/vn/game/valorant).
 * Kiểm tra ngày 01/12/2026. VNG đổi giá thì cập nhật bảng này.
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
  /** Tổng tiền phải nạp (VND). */
  vnd: number;
  /** Tổng VP nhận được (≥ số VP cần). */
  vp: number;
  /** Các gói cần mua, gói lớn trước. */
  packs: { vp: number; vnd: number; count: number }[];
}

const cache = new Map<number, TopUpPlan>();

/**
 * Tổ hợp gói rẻ nhất để có ít nhất `needVp` VP (quy hoạch động, không giới hạn số gói mỗi loại).
 * Cùng giá thì chọn ít gói hơn, rồi tới nhận nhiều VP hơn.
 */
export function cheapestTopUp(needVp: number): TopUpPlan | null {
  const need = Math.ceil(needVp);
  if (need <= 0) return null;
  const hit = cache.get(need);
  if (hit) return hit;

  // Số VP rất lớn (định giá cả kho skin): phần lớn chắc chắn là gói to nhất (tỉ lệ VP/tiền tốt nhất) →
  // lấy trước các gói to, chỉ chạy quy hoạch động cho phần dư < ~53k VP (tránh hàng triệu vòng lặp trên luồng JS).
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

/** Từ ngưỡng này trở lên thì lấy trước các gói to nhất (phần dư còn lại cho quy hoạch động: 26.750–40.000 VP). */
const BULK_FROM = 40_000;

function cheapestTopUpExact(need: number): TopUpPlan | null {
  const hit = cache.get(need);
  if (hit) return hit;

  // cost[v] = tiền rẻ nhất để có ĐÚNG v VP; chỉ cần xét tới need + gói lớn nhất.
  const limit = need + ZALOPAY_VP_PACKS[ZALOPAY_VP_PACKS.length - 1].vp;
  const cost = new Float64Array(limit + 1).fill(Infinity);
  const from = new Int8Array(limit + 1).fill(-1);
  const count = new Int32Array(limit + 1);
  cost[0] = 0;
  for (let v = 1; v <= limit; v++) {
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
