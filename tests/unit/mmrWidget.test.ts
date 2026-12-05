/** Dữ liệu widget MMR (Elo). */
import { buildMmrWidgetProps, mmrOffsetLabel, mmrTrendChange } from '@/services/mmrWidget';
import type { MmrEstimate, MmrPoint } from '@/services/mmrEstimate';

const est: MmrEstimate = {
  wins: 10,
  losses: 8,
  avgWin: 24.4,
  avgLoss: 15.2,
  tier: 12,
  rr: 50,
  estimatedTier: 13,
  offsetTiers: 0.5,
  position: 13,
  rankPosition: 12.5,
  verdict: 'higher',
  confidence: 'high',
};
const pts = (a: number, b: number): MmrPoint[] => [
  { matchId: 'a', time: 1, rank: 12, mmr: a },
  { matchId: 'b', time: 2, rank: 12, mmr: b },
];

describe('buildMmrWidgetProps', () => {
  it('chưa Pro → khoá, không có dữ liệu', () => {
    const p = buildMmrWidgetProps(est, [], undefined, 'A#1', false);
    expect(p.locked).toBe(true);
    expect(p.estimate).toBeNull();
  });
  it('chưa đủ trận → estimate null nhưng không khoá', () => {
    const p = buildMmrWidgetProps(null, [], undefined, 'A#1', true);
    expect(p.locked).toBe(false);
    expect(p.estimate).toBeNull();
    expect(p.labels.notEnough).toBeTruthy();
  });
  it('có ước tính → làm tròn RR, có xu hướng', () => {
    const p = buildMmrWidgetProps(est, pts(12, 13.2), undefined, 'A#1', true);
    expect(p.estimate!.avgWin).toBe(24);
    expect(p.estimate!.avgLoss).toBe(15);
    expect(p.estimate!.trendSign).toBe(1);
    expect(p.estimate!.trend).toContain('1');
    expect(p.estimate!.color).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
  it('chỉ 1 điểm → không có xu hướng', () => {
    const p = buildMmrWidgetProps(est, pts(12, 12).slice(0, 1), undefined, 'A#1', true);
    expect(p.estimate!.trend).toBeNull();
  });
});

describe('helpers', () => {
  it('mmrTrendChange làm tròn nửa bậc', () => {
    expect(mmrTrendChange(pts(12, 13.3))).toBe(1.5);
    expect(mmrTrendChange(pts(13, 12.1))).toBe(-1);
    expect(mmrTrendChange([])).toBe(0);
  });
  it('mmrOffsetLabel', () => {
    expect(mmrOffsetLabel(0)).toBe('ngang rank');
    expect(mmrOffsetLabel(1)).toContain('cao hơn');
    expect(mmrOffsetLabel(-1.5)).toContain('1.5');
  });
});
