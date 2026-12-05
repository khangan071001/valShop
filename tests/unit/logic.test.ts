import { APP_DEFAULT, buildCrosshairCode, parseCrosshairCode } from '@/services/crosshair';
import { computeDeepMatch } from '@/services/deepAnalysis';
import { summarizeMatch } from '@/services/matches';
import { shopDateKey, shopResetLocalTime, storeShopDate } from '@/services/shopHistory';
import { computeStreak } from '@/services/streak';
import { buildAppearanceStats } from '@/services/appearanceStats';

import { makeMatch, makeStorefront, PUUID } from '../fixtures/riot';

describe('Thời gian reset shop (00:00 UTC)', () => {
  it('ngày shop đổi đúng lúc 00:00 UTC, không theo giờ máy', () => {
    expect(shopDateKey(Date.UTC(2026, 11, 3, 23, 59, 59))).toBe('2026-12-03');
    expect(shopDateKey(Date.UTC(2026, 11, 4, 0, 0, 0))).toBe('2026-12-04');
  });
  it('qua năm mới / tháng 2 năm nhuận', () => {
    expect(shopDateKey(Date.UTC(2026, 11, 31, 23, 0))).toBe('2026-12-31');
    expect(shopDateKey(Date.UTC(2028, 1, 29, 12))).toBe('2028-02-29');
  });
  it('shop Riot chưa xoay (còn ~0 giây) vẫn được tính là shop hôm trước', () => {
    const justAfterReset = Date.UTC(2026, 11, 4, 0, 0, 30);
    // Riot trả shop cũ: còn -30 giây → ngày shop là 03/12.
    expect(storeShopDate(makeStorefront({ remainingSec: -30 }), justAfterReset)).toBe('2026-12-03');
    // Shop mới: còn ~24 giờ → ngày 04/12.
    expect(storeShopDate(makeStorefront({ remainingSec: 86_370 }), justAfterReset)).toBe('2026-12-04');
  });
  it('giờ đổi shop theo giờ máy có định dạng HH:MM', () => {
    expect(shopResetLocalTime(5)).toMatch(/^\d{2}:\d{2}$/);
    // Tính độc lập: 00:05 UTC hôm nay + chênh lệch múi giờ của máy (tại đúng thời điểm đó, đã gồm giờ mùa hè).
    const at = new Date();
    at.setUTCHours(0, 5, 0, 0);
    const minutes = (((5 - at.getTimezoneOffset()) % 1440) + 1440) % 1440;
    const expected = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    expect(shopResetLocalTime(5)).toBe(expected);
  });
});

describe('Chuỗi ngày mở app', () => {
  it('đếm chuỗi liên tiếp, đứt khi bỏ 1 ngày', () => {
    const r = computeStreak(['2026-12-01', '2026-12-02', '2026-12-03'], '2026-12-03');
    expect(r).toMatchObject({ current: 3, best: 3, openedToday: true });
    expect(computeStreak(['2026-12-01'], '2026-12-03').current).toBe(0);
  });
  it('lịch sử rỗng', () => {
    expect(computeStreak([], '2026-12-03')).toMatchObject({ current: 0, best: 0, totalDays: 0 });
  });
});

describe('Mã tâm ngắm', () => {
  it('tạo rồi đọc lại giữ nguyên thông số', () => {
    const ch = { ...APP_DEFAULT, color: 5, dot: true, innerLength: 6 };
    const parsed = parseCrosshairCode(buildCrosshairCode(ch));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.crosshair).toMatchObject(ch);
  });
  it('đủ 8 màu trong game (0–7) không bị coi là màu tùy chỉnh', () => {
    for (let c = 0; c <= 7; c++) {
      const r = parseCrosshairCode(`0;P;c;${c}`);
      expect(r.ok && !r.customColor && r.crosshair.color === c).toBe(true);
    }
  });
  it('mã rác không làm crash', () => {
    expect(parseCrosshairCode('').ok).toBe(false);
    expect(parseCrosshairCode('xin chào').ok).toBe(false);
  });
});

describe('Kết quả trận', () => {
  it('đầu hàng khi tỉ số hòa vẫn tính theo cờ thắng của Riot', () => {
    expect(summarizeMatch(makeMatch({ score: [8, 8], myTeamWon: true, enemyWon: false }), PUUID)?.result).toBe('win');
    expect(summarizeMatch(makeMatch({ score: [8, 8], myTeamWon: false, enemyWon: true }), PUUID)?.result).toBe('loss');
    expect(summarizeMatch(makeMatch({ score: [12, 12], myTeamWon: false, enemyWon: false }), PUUID)?.result).toBe('draw');
  });
  it('không có mình trong trận → null', () => {
    expect(summarizeMatch(makeMatch(), 'someone-else')).toBeNull();
  });
  it('dữ liệu trận thiếu danh sách người chơi không làm crash', () => {
    const broken = { ...makeMatch(), players: undefined } as never;
    expect(() => summarizeMatch(broken, PUUID)).not.toThrow();
  });
});

describe('Clutch (phân tích sâu)', () => {
  const allyKills = ['b2', 'b3', 'b4', 'b5'].map((v, i) => ({ t: 1000 + i * 100, killer: 'r1', victim: v }));

  it('đồng đội chết hết, mình còn sống → 1 lần clutch 1v5, thắng round', () => {
    const d = computeDeepMatch(makeMatch({ rounds: [{ winningTeam: 'Blue', kills: allyKills }] }), PUUID)!;
    expect(d.clutchAttempts).toBe(1);
    expect(d.clutchWon[5]).toBe(1);
  });
  it('đồng đội AFK không chặn việc đếm clutch', () => {
    const kills = allyKills.slice(0, 3); // b5 AFK, không ai giết
    const d = computeDeepMatch(makeMatch({ rounds: [{ winningTeam: 'Red', kills, afk: ['b5'] }] }), PUUID)!;
    expect(d.clutchAttempts).toBe(1);
  });
  it('molly của người đã chết không "hồi sinh" họ', () => {
    const kills = [
      { t: 500, killer: 'r1', victim: 'b2' },
      { t: 600, killer: 'b2', victim: 'r2', type: 'Ability' }, // b2 đã chết, chiêu vẫn gây sát thương
      ...allyKills.slice(1),
    ];
    const d = computeDeepMatch(makeMatch({ rounds: [{ winningTeam: 'Red', kills }] }), PUUID)!;
    expect(d.clutchAttempts).toBe(1);
  });
});

describe('Thống kê skin xuất hiện', () => {
  const snap = (date: string, offers: string[], night: string[] = []) => ({
    date,
    fetchedAt: 0,
    offers: offers.map((levelUuid) => ({ levelUuid, price: 875 })),
    bundleIds: [],
    nightMarket: night.map((levelUuid) => ({ levelUuid, price: 400, discountPercent: 30 })),
  });
  it('một đợt Chợ Đêm kéo dài nhiều ngày chỉ tính 1 lần', () => {
    const days = Array.from({ length: 14 }, (_, i) => snap(`2026-01-${String(i + 1).padStart(2, '0')}`, [], ['A']));
    const stats = buildAppearanceStats({ acc: days.reverse() });
    expect(stats.bySkin.get('A')?.night).toBe(1);
  });
  it('lịch sử rỗng', () => {
    expect(buildAppearanceStats({}).trackedDays).toBe(0);
  });
});
