import { cheapestTopUp, ZALOPAY_VP_PACKS } from '@/constants/vpPacks';
import { battlePassPace } from '@/services/battlePassPace';
import { computeShopScore } from '@/services/shopScore';

describe('cheapestTopUp — gói nạp VP rẻ nhất', () => {
  it('không cần nạp khi đủ VP (≤ 0)', () => {
    expect(cheapestTopUp(0)).toBeNull();
    expect(cheapestTopUp(-500)).toBeNull();
  });

  it('đủ VP yêu cầu và tổng tiền / VP khớp các gói', () => {
    for (const need of [1, 52, 53, 875, 1775, 6551, 13250, 39_999, 40_001, 123_456, 712_345]) {
      const plan = cheapestTopUp(need)!;
      const vp = plan.packs.reduce((s, p) => s + p.vp * p.count, 0);
      const vnd = plan.packs.reduce((s, p) => s + p.vnd * p.count, 0);
      expect(plan.vp).toBe(vp);
      expect(plan.vnd).toBe(vnd);
      expect(plan.vp).toBeGreaterThanOrEqual(need);
    }
  });

  it('một gói duy nhất khi đúng mệnh giá', () => {
    for (const p of ZALOPAY_VP_PACKS) {
      const plan = cheapestTopUp(p.vp)!;
      expect(plan.vnd).toBeLessThanOrEqual(p.vnd);
    }
  });

  it('số lớn (định giá kho skin) vẫn nhanh', () => {
    const t = Date.now();
    cheapestTopUp(987_654);
    expect(Date.now() - t).toBeLessThan(500);
  });
});

describe('battlePassPace — XP/ngày cần cày', () => {
  const now = Date.UTC(2026, 11, 3);
  it('trừ XP nhiệm vụ tuần rồi chia số ngày còn lại', () => {
    expect(battlePassPace(100_000, 10_000, now + 10 * 86_400_000, now)).toEqual({ daysLeft: 10, perDay: 9000, afterMissions: 90_000 });
  });
  it('Act đã hết → 0 ngày, không chia cho 0', () => {
    const r = battlePassPace(100_000, 0, now - 1, now);
    expect(r.daysLeft).toBe(0);
    expect(r.perDay).toBeNull();
  });
  it('không biết ngày kết thúc', () => {
    expect(battlePassPace(500, 1000, null, now)).toEqual({ daysLeft: null, perDay: null, afterMissions: 0 });
  });
});

describe('computeShopScore — điểm shop 0–10', () => {
  it('chưa đủ 7 ngày lịch sử → không có phần trăm', () => {
    const r = computeShopScore({ prices: [875, 875, 875, 875], tierRanks: [0, 0, 0, 0], wished: 0, rare: 0, pastTotals: [1, 2] });
    expect(r.percentile).toBeNull();
    expect(r.score).toBeGreaterThanOrEqual(0);
    expect(r.score).toBeLessThanOrEqual(10);
  });
  it('shop đắt nhất lịch sử, toàn Ultra, có skin yêu thích + hiếm → 10 điểm', () => {
    const r = computeShopScore({
      prices: [3550, 3550, 3550, 3550],
      tierRanks: [4, 4, 4, 4],
      wished: 2,
      rare: 3,
      pastTotals: Array(10).fill(3500),
    });
    expect(r.percentile).toBe(100);
    expect(r.score).toBe(10);
  });
  it('không bao giờ NaN với dữ liệu rỗng', () => {
    const r = computeShopScore({ prices: [], tierRanks: [], wished: 0, rare: 0, pastTotals: [] });
    expect(Number.isNaN(r.score)).toBe(false);
  });
});
