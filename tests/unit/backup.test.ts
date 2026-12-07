import { applyBackupData } from '@/services/backup';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import type { CompetitiveUpdate } from '@/types/riot';

const PUUID = '11111111-1111-1111-1111-111111111111';

const update = (id: string, time: number, earned = 20): CompetitiveUpdate => ({
  MatchID: id,
  MapID: '/Game/Maps/Ascent/Ascent',
  SeasonID: 'act-1',
  MatchStartTime: time,
  TierAfterUpdate: 12,
  TierBeforeUpdate: 12,
  RankedRatingAfterUpdate: 50,
  RankedRatingBeforeUpdate: 30,
  RankedRatingEarned: earned,
});

beforeEach(() => {
  appStorage.clearAll();
});

describe('applyBackupData — khôi phục sao lưu', () => {
  it('khôi phục được rrseason:* và mmrmatches:* (dạng mảng trận)', () => {
    const rr = [update('m1', 1000)];
    const mmr = [update('m2', 2000), update('m1', 1000)];
    const count = applyBackupData({
      [`rrseason:${PUUID}`]: JSON.stringify(rr),
      [`mmrmatches:${PUUID}`]: JSON.stringify(mmr),
    });
    expect(count).toBe(2);
    expect(readJSON<CompetitiveUpdate[]>(appStorage, `rrseason:${PUUID}`)).toEqual(rr);
    expect(readJSON<CompetitiveUpdate[]>(appStorage, `mmrmatches:${PUUID}`)).toEqual(mmr);
  });

  it('trộn mmrmatches:* với dữ liệu sẵn có trên máy theo MatchID (ưu tiên bản trên máy, mới nhất trước)', () => {
    writeJSON(appStorage, `mmrmatches:${PUUID}`, [update('m3', 3000, 25), update('m2', 2000, 18)]);
    const count = applyBackupData({
      [`mmrmatches:${PUUID}`]: JSON.stringify([update('m2', 2000, 10), update('m1', 1000, 15)]),
    });
    expect(count).toBe(1);
    const merged = readJSON<CompetitiveUpdate[]>(appStorage, `mmrmatches:${PUUID}`);
    expect(merged?.map((m) => m.MatchID)).toEqual(['m3', 'm2', 'm1']);
    expect(merged?.find((m) => m.MatchID === 'm2')?.RankedRatingEarned).toBe(18);
  });

  it('từ chối dữ liệu rrseason/mmrmatches hỏng hoặc không phải mảng trận hợp lệ', () => {
    const count = applyBackupData({
      [`rrseason:${PUUID}`]: JSON.stringify([{ bad: true }]),
      [`mmrmatches:${PUUID}`]: JSON.stringify({ notAnArray: true }),
      auth: JSON.stringify({ state: {} }), // không nằm trong ALLOWED
    });
    expect(count).toBe(0);
    expect(appStorage.getAllKeys()).toHaveLength(0);
  });
});
