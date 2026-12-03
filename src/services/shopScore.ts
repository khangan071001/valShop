/**
 * "Điểm shop hôm nay" (Pro) — điểm 0–10 CHO VUI, so shop hôm nay với chính lịch sử shop của bạn.
 * Không phải xác suất: Riot không công bố cách chọn skin cho shop. Mọi thành phần đều hiển thị rõ cho người dùng.
 */
export interface ShopScoreInput {
  /** Giá VP của các skin hôm nay. */
  prices: number[];
  /** Bậc của từng skin (CONTENT_TIER.rank: 0 Select … 4 Ultra). */
  tierRanks: number[];
  /** Số skin hôm nay nằm trong Yêu thích. */
  wished: number;
  /** Số skin có huy hiệu "lần đầu thấy" / "lâu mới ra lại". */
  rare: number;
  /** Tổng giá shop của các NGÀY TRƯỚC (không gồm hôm nay). */
  pastTotals: number[];
}

export interface ShopScore {
  score: number;
  /** % shop trước có tổng giá thấp hơn hôm nay (null nếu chưa đủ 7 ngày lịch sử). */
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
    // Chưa đủ lịch sử: so với mức trần lý thuyết (4 skin Ultra ≈ 9.900 VP).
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
