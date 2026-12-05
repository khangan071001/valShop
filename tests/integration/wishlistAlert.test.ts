/**
 * Luồng thông báo shop (runWishlistCheck) với shop giả lập: Wishlist, Chợ Đêm, chống thông báo trùng.
 * Không gọi mạng: lần tải shop được thay bằng dữ liệu mẫu.
 */
import * as Notifications from 'expo-notifications';

import { useProStore } from '@/services/pro';
import { appStorage } from '@/services/storage';
import { useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';
import type { StorefrontResponse } from '@/types/riot';

import { makeStorefront, PUUID } from '../fixtures/riot';

let mockStore: StorefrontResponse;
const mockFetch = jest.fn(async () => {
  await new Promise((r) => setTimeout(r, 5)); // mô phỏng độ trễ mạng để hai lần kiểm tra chồng lên nhau
  return mockStore;
});
jest.mock('@/services/shopHistory', () => {
  const actual = jest.requireActual('@/services/shopHistory');
  return { ...actual, fetchAndRecordStorefront: () => mockFetch() };
});
jest.mock('@/services/assetMapper', () => ({
  getSkinByLevelUuid: (id: string) => ({ displayName: `Skin ${id.slice(-2)}`, contentTierUuid: null }),
  getBundle: () => ({ displayName: 'Bundle' }),
  requireIndex: () => ({ seasons: [], contracts: {}, missions: {} }),
  resolveItemDisplay: () => ({ name: 'Item' }),
}));
jest.mock('@/api/riotEndpoints', () => ({
  riotEndpoints: {
    getContracts: jest.fn(async () => ({ Contracts: [], Missions: [] })),
    getWallet: jest.fn(async () => ({ Balances: {} })),
  },
}));

// eslint-disable-next-line import/first
import { runWishlistCheck } from '@/services/wishlistAlert';

const WISHED = '00000000-0000-4000-8000-000000000002';
const NIGHT_ITEM = '00000000-0000-4000-8000-000000000777';
const schedule = Notifications.scheduleNotificationAsync as jest.Mock;
let now = Date.UTC(2026, 11, 4, 3, 0); // 10:00 giờ VN — đã qua giờ đổi shop

beforeEach(() => {
  appStorage.clearAll();
  schedule.mockClear();
  mockFetch.mockClear();
  now = Date.UTC(2026, 11, 4, 3, 0);
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  mockStore = makeStorefront();
  useAuthStore.setState({
    accounts: { [PUUID]: { puuid: PUUID, gameName: 'Tester', tagLine: 'VN1', shard: 'ap', addedAt: 1 } },
    activePuuid: PUUID,
    puuid: PUUID,
    isAuthenticated: true,
  } as never);
  useWishlistStore.setState({ skinLevelUuids: [WISHED], notificationsEnabled: true, nightMarketAlert: true, bundleAlert: false, smartReminders: false });
  useProStore.setState({ isPro: true });
});
afterEach(() => jest.restoreAllMocks());

const titles = () => schedule.mock.calls.map((c) => (c[0] as { content: { title: string } }).content.title);

describe('runWishlistCheck', () => {
  it('shop có skin yêu thích → báo đúng 1 lần trong ngày', async () => {
    expect(await runWishlistCheck()).toBe('notified');
    expect(schedule).toHaveBeenCalledTimes(1);
    await runWishlistCheck();
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('hai lần kiểm tra chồng nhau (mở app + tác vụ nền) không bắn thông báo trùng', async () => {
    await Promise.all([runWishlistCheck(), runWishlistCheck(), runWishlistCheck()]);
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('Riot chưa xoay shop (shop hôm qua) → chưa báo, lần sau thử lại', async () => {
    mockStore = makeStorefront({ remainingSec: -60 });
    await runWishlistCheck();
    expect(schedule).not.toHaveBeenCalled();
    mockStore = makeStorefront();
    now += 10 * 60_000;
    await runWishlistCheck();
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('không có tài khoản → bỏ qua, không gọi API', async () => {
    useAuthStore.setState({ accounts: {}, activePuuid: null, puuid: null, isAuthenticated: false } as never);
    expect(await runWishlistCheck()).toBe('skipped');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('lỗi mạng / Riot 503 không làm hỏng lần kiểm tra sau', async () => {
    mockFetch.mockRejectedValueOnce(new Error('503'));
    await expect(runWishlistCheck()).rejects.toThrow('503');
    expect(await runWishlistCheck()).toBe('notified');
  });

  it('Chợ Đêm: lần kiểm tra đầu chỉ ghi nhớ; đợt mới sau đó mới báo', async () => {
    useWishlistStore.setState({ skinLevelUuids: [] });
    mockStore = makeStorefront({ night: [{ offerId: 'o1', itemId: NIGHT_ITEM, price: 500, discount: 40 }] });
    await runWishlistCheck();
    expect(titles().some((t) => t.includes('Chợ Đêm'))).toBe(false);

    now += 20 * 86_400_000; // đợt Chợ Đêm sau
    mockStore = makeStorefront({ night: [{ offerId: 'o2', itemId: NIGHT_ITEM, price: 500, discount: 30 }] });
    await runWishlistCheck();
    expect(titles().filter((t) => t.includes('Chợ Đêm'))).toHaveLength(1);
  });

  it('skin yêu thích trong Chợ Đêm chỉ báo 1 lần mỗi đợt (không lặp mỗi sáng)', async () => {
    useWishlistStore.setState({ skinLevelUuids: [NIGHT_ITEM], nightMarketAlert: false });
    mockStore = makeStorefront({ night: [{ offerId: 'o1', itemId: NIGHT_ITEM, price: 500, discount: 40 }] });
    await runWishlistCheck();
    expect(schedule).toHaveBeenCalledTimes(1);
    now += 86_400_000; // sáng hôm sau, cùng đợt Chợ Đêm
    await runWishlistCheck();
    expect(schedule).toHaveBeenCalledTimes(1);
  });

  it('Riot đăng bài công bố Chợ Đêm → báo 1 lần; còn < 24 giờ → nhắc 1 lần', async () => {
    useWishlistStore.setState({ skinLevelUuids: [] });
    const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      items: [{ title: 'VALORANT Night Market returns December 11', publishedAt: '2026-12-04T17:00:00.000Z', action: { payload: { url: '/en-us/news/nm' } } }],
    })}</script>`;
    (globalThis.fetch as jest.Mock).mockResolvedValue({ ok: true, text: async () => html });
    await runWishlistCheck();
    expect(titles().filter((t) => t.includes('công bố Chợ Đêm'))).toHaveLength(1);
    now += 4 * 3600_000; // vài giờ sau: không báo lại
    await runWishlistCheck();
    expect(titles().filter((t) => t.includes('công bố Chợ Đêm'))).toHaveLength(1);
    now = Date.UTC(2026, 11, 10, 12); // còn 12 giờ tới 11/12
    await runWishlistCheck();
    expect(titles().filter((t) => t.includes('sắp mở'))).toHaveLength(1);
    await runWishlistCheck();
    expect(titles().filter((t) => t.includes('sắp mở'))).toHaveLength(1);
  });

  it('bản miễn phí không gửi thông báo Chợ Đêm (tính năng Pro)', async () => {
    useProStore.setState({ isPro: false });
    useWishlistStore.setState({ skinLevelUuids: [] });
    appStorage.set(`alerts.nightMarket.${PUUID}`, '');
    mockStore = makeStorefront({ night: [{ offerId: 'o9', itemId: NIGHT_ITEM, price: 500, discount: 40 }] });
    await runWishlistCheck();
    expect(titles().some((t) => t.includes('Chợ Đêm'))).toBe(false);
  });
});
