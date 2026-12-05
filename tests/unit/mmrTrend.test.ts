/** Chuỗi MMR theo thời gian + lưu lịch sử trận trên máy. */
import { MAX_STORED_MATCHES, mergeMmrMatches, readMmrMatches } from '@/services/mmrHistory';
import { mmrTrend } from '@/services/mmrEstimate';
import type { CompetitiveUpdate } from '@/types/riot';

let id = 0;
const m = (rr: number, opts: Partial<CompetitiveUpdate> = {}): CompetitiveUpdate => ({
  MatchID: `t${++id}`,
  MapID: '/Game/Maps/Ascent/Ascent',
  SeasonID: 'act-1',
  MatchStartTime: 2_000_000 + id * 1000,
  TierAfterUpdate: 12,
  TierBeforeUpdate: 12,
  RankedRatingAfterUpdate: 50,
  RankedRatingBeforeUpdate: 50,
  RankedRatingEarned: rr,
  ...opts,
});

describe('mmrTrend', () => {
  it('chỉ có điểm khi đủ 3 thắng / 3 thua, cũ → mới', () => {
    const list = [m(20), m(-20), m(20), m(-20), m(20), m(-20), m(20)];
    const pts = mmrTrend(list);
    expect(pts.length).toBe(2); // từ trận thứ 6 trở đi
    expect(pts[0]!.time).toBeLessThan(pts[1]!.time);
    expect(pts[0]!.rank).toBeCloseTo(12.5);
  });
  it('MMR đi lên khi bắt đầu thắng nhiều RR hơn', () => {
    const list = [m(15), m(-25), m(15), m(-25), m(15), m(-25), m(28), m(28), m(28), m(28), m(28), m(28)];
    const pts = mmrTrend(list);
    expect(pts[pts.length - 1]!.mmr).toBeGreaterThan(pts[0]!.mmr);
  });
  it('bỏ trận trùng và trận phân hạng, giới hạn số điểm', () => {
    const base = Array.from({ length: 60 }, (_, i) => m(i % 2 ? 20 : -20));
    const pts = mmrTrend([...base, ...base, m(20, { IsPlacementMatch: true })], 10);
    // 10 trận cuối, trong đó 1 trận phân hạng bị bỏ qua
    expect(pts.length).toBe(9);
    expect(new Set(pts.map((p) => p.matchId)).size).toBe(9);
  });
  it('dữ liệu rỗng → không có điểm', () => {
    expect(mmrTrend([])).toEqual([]);
  });
});

describe('mergeMmrMatches', () => {
  it('cộng dồn, bỏ trùng, mới nhất trước', () => {
    const a = [m(20), m(-20)];
    mergeMmrMatches('p1', a);
    const merged = mergeMmrMatches('p1', [a[1]!, m(25)]);
    expect(merged.length).toBe(3);
    expect(merged[0]!.RankedRatingEarned).toBe(25);
    expect(readMmrMatches('p1').length).toBe(3);
    expect(readMmrMatches('other')).toEqual([]);
  });
  it('giới hạn số trận lưu', () => {
    mergeMmrMatches('p2', Array.from({ length: MAX_STORED_MATCHES + 20 }, () => m(10)));
    expect(readMmrMatches('p2').length).toBe(MAX_STORED_MATCHES);
  });
});
