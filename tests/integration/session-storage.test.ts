/** Phiên đăng nhập (Keychain giả lập), lịch sử shop, cache trận: dữ liệu không rò sau đăng xuất, dữ liệu hỏng không làm crash. */
import { clearSession, loadSession, saveSession } from '@/services/secureSession';
import { pruneMatchCache } from '@/services/matchCache';
import { readQueryCache, writeQueryCache } from '@/services/queryCache';
import { readHistory, saveSnapshot, toSnapshot } from '@/services/shopHistory';
import { appStorage } from '@/services/storage';
import { useAuthStore } from '@/store/useAuthStore';

import { mockKeychain } from '../setup';
import { makeStorefront, PUUID } from '../fixtures/riot';

const session = { accessToken: 'AT', idToken: 'IT', entitlementsToken: 'ET', ssid: 'SSID', expiresAt: 123 };

beforeEach(() => {
  appStorage.clearAll();
  mockKeychain.clear();
  useAuthStore.setState({
    accounts: { [PUUID]: { puuid: PUUID, gameName: 'A', tagLine: '1', shard: 'ap', addedAt: 1 } },
    activePuuid: PUUID,
  } as never);
});

describe('Phiên đăng nhập trong Keychain', () => {
  it('lưu rồi đọc lại được; token KHÔNG nằm trong MMKV', async () => {
    await saveSession(PUUID, session);
    expect(await loadSession(PUUID)).toEqual(session);
    const mmkvDump = appStorage.getAllKeys().map((k) => appStorage.getString(k) ?? '').join('|');
    expect(mmkvDump).not.toMatch(/SSID|AT|ET/);
  });

  it('đăng xuất xóa sạch token', async () => {
    await saveSession(PUUID, session);
    await clearSession(PUUID);
    expect(await loadSession(PUUID)).toBeNull();
    expect([...mockKeychain.keys()].some((k) => k.includes(PUUID))).toBe(false);
  });

  it('đăng xuất trong lúc đang ghi phiên → token không quay lại', async () => {
    const saving = saveSession(PUUID, session);
    await clearSession(PUUID);
    await saving;
    expect(await loadSession(PUUID)).toBeNull();
  });
});

describe('Lịch sử shop', () => {
  it('ghi lịch sử cho tài khoản đang đăng nhập', () => {
    saveSnapshot(PUUID, toSnapshot(makeStorefront(), Date.now()));
    expect(readHistory(PUUID)).toHaveLength(1);
  });

  it('không ghi lại lịch sử của tài khoản đã đăng xuất', () => {
    useAuthStore.setState({ accounts: {}, activePuuid: null } as never);
    saveSnapshot(PUUID, toSnapshot(makeStorefront(), Date.now()));
    expect(readHistory(PUUID)).toHaveLength(0);
  });

  it('dữ liệu lịch sử hỏng không làm crash, bỏ qua bản ghi lỗi', () => {
    appStorage.set(`history:${PUUID}`, '{"2026-12-01":{"date":"2026-12-01"},"x":null');
    expect(readHistory(PUUID)).toEqual([]);
    appStorage.set(`history:${PUUID}`, JSON.stringify({ a: { date: '2026-12-01' }, b: { date: '2026-12-02', offers: [] } }));
    expect(readHistory(PUUID).map((s) => s.date)).toEqual(['2026-12-02']);
  });
});

describe('Cache dữ liệu Riot', () => {
  it('không ghi cache cho tài khoản đã đăng xuất', () => {
    useAuthStore.setState({ accounts: {} } as never);
    writeQueryCache('wallet', PUUID, 'ap', { VP: 1 });
    expect(appStorage.getAllKeys().some((k) => k.startsWith('qcache:'))).toBe(false);
  });
  it('ghi / đọc cache theo tài khoản + khu vực', () => {
    writeQueryCache('wallet', PUUID, 'ap', { VP: 1 });
    expect(readQueryCache('wallet', PUUID, 'ap')?.data).toEqual({ VP: 1 });
    expect(readQueryCache('wallet', PUUID, 'na')).toBeUndefined();
  });
});

describe('Dọn cache trận', () => {
  it('xóa trận quá 7 tháng và dữ liệu hỏng, giữ trận mới + lịch sử shop', async () => {
    const now = Date.UTC(2026, 11, 4);
    appStorage.set(`match:${PUUID}:new`, JSON.stringify({ startedAt: now - 86_400_000 }));
    appStorage.set(`match:${PUUID}:old`, JSON.stringify({ startedAt: now - 300 * 86_400_000 }));
    appStorage.set(`match:${PUUID}:bad`, 'không phải JSON');
    appStorage.set(`history:${PUUID}`, '{}');
    await pruneMatchCache(now);
    const kept = appStorage.getAllKeys().filter((k) => k.startsWith('match:') || k.startsWith('history:'));
    expect(kept.sort()).toEqual([`history:${PUUID}`, `match:${PUUID}:new`].sort());
  });
});
