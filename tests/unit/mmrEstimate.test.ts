/** Ước tính MMR từ RR cộng / trừ (dữ liệu giả lập). */
import { estimateMmr } from '@/services/mmrEstimate';
import type { CompetitiveUpdate } from '@/types/riot';

let id = 0;
const m = (rr: number, opts: Partial<CompetitiveUpdate> = {}): CompetitiveUpdate => ({
  MatchID: `m${++id}`,
  MapID: '/Game/Maps/Ascent/Ascent',
  SeasonID: 'act-1',
  MatchStartTime: 1_000_000 + id * 1000,
  TierAfterUpdate: 12, // Vàng 1
  TierBeforeUpdate: 12,
  RankedRatingAfterUpdate: 50,
  RankedRatingBeforeUpdate: 50,
  RankedRatingEarned: rr,
  ...opts,
});
const series = (wins: number[], losses: number[]) => [...wins.map((r) => m(r)), ...losses.map((r) => m(-r))];

describe('estimateMmr', () => {
  it('thắng nhiều thua ít → MMR cao hơn rank', () => {
    const e = estimateMmr(series([26, 27, 25, 28, 26, 25], [13, 14, 12, 15]))!;
    expect(e.verdict).toBe('higher');
    expect(e.offsetTiers).toBeGreaterThan(0);
    expect(e.estimatedTier).toBeGreaterThan(12);
  });
  it('cộng / trừ ngang nhau → ngang rank', () => {
    const e = estimateMmr(series([20, 21, 19, 20], [20, 19, 21, 20]))!;
    expect(e.verdict).toBe('same');
    expect(e.offsetTiers).toBe(0);
    expect(e.estimatedTier).toBe(12);
  });
  it('thắng ít thua nhiều → MMR thấp hơn rank', () => {
    const e = estimateMmr(series([12, 13, 11, 14], [27, 28, 26, 25]))!;
    expect(e.verdict).toBe('lower');
    expect(e.estimatedTier).toBeLessThan(12);
  });
  it('chưa đủ 3 thắng / 3 thua → không ước tính', () => {
    expect(estimateMmr(series([20, 20], [20, 20, 20]))).toBeNull();
    expect(estimateMmr([])).toBeNull();
  });
  it('bỏ qua trận phân hạng, trận 0 RR, trận mùa trước, trận trùng', () => {
    const base = series([20, 20, 20], [20, 20, 20]);
    const noise = [
      m(60, { IsPlacementMatch: true }),
      m(0),
      m(-40, { SeasonID: 'act-0', MatchStartTime: 1 }),
      { ...base[0]! },
    ];
    const e = estimateMmr([...base, ...noise])!;
    expect(e.wins).toBe(3);
    expect(e.losses).toBe(3);
    expect(e.avgWin).toBe(20);
    expect(e.avgLoss).toBe(20);
  });
  it('không vượt quá Sắt 1 / Tỏa Sáng', () => {
    const low = estimateMmr(series([5, 5, 5], [40, 40, 40]).map((x) => ({ ...x, TierAfterUpdate: 3, RankedRatingAfterUpdate: 0 })))!;
    expect(low.estimatedTier).toBe(3);
    const high = estimateMmr(series([40, 40, 40], [5, 5, 5]).map((x) => ({ ...x, TierAfterUpdate: 27, RankedRatingAfterUpdate: 400 })))!;
    expect(high.estimatedTier).toBe(27);
  });
  it('độ tin cậy tăng theo số trận', () => {
    expect(estimateMmr(series([20, 20, 20], [20, 20, 20]))!.confidence).toBe('low');
    expect(estimateMmr(series(Array(8).fill(20), Array(8).fill(20)))!.confidence).toBe('high');
  });
});
