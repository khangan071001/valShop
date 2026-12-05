/**
 * Lớp gọi API Riot (riotClient): giả lập máy chủ Riot bằng adapter axios — không gọi mạng thật.
 * Kiểm tra: gắn header đúng tài khoản, 401 → làm mới phiên rồi thử lại, 400 → cập nhật ClientVersion,
 * thông báo lỗi thân thiện cho 403 / 404 / 429 / 503 / mất mạng / timeout, không lộ token.
 */
import { AxiosError, AxiosHeaders, type AxiosAdapter, type InternalAxiosRequestConfig } from 'axios';

import { useAuthStore } from '@/store/useAuthStore';

import { PUUID, PUUID_2 } from '../fixtures/riot';

const mockSessions: Record<string, { accessToken: string; entitlementsToken: string }> = {};
const mockRefresh = jest.fn();
jest.mock('@/api/riotAuth', () => {
  class SessionExpiredError extends Error {}
  return {
    SessionExpiredError,
    getValidSession: jest.fn(async (puuid: string) => mockSessions[puuid]),
    refreshSession: (...args: unknown[]) => mockRefresh(...args),
  };
});
jest.mock('@/api/valorantApi', () => ({
  valorantApi: { getVersion: jest.fn(async () => ({ riotClientVersion: 'release-10.00-shipping-1-3000000' })) },
}));
jest.mock('@/services/assetMapper', () => ({ getCachedRiotClientVersion: () => 'release-09.00-shipping-1-2000000' }));

// eslint-disable-next-line import/first
import { describeRiotError, riotClient } from '@/api/riotClient';
// eslint-disable-next-line import/first
import { SessionExpiredError } from '@/api/riotAuth';

type Reply = { status: number; data?: unknown } | 'network' | 'timeout';

function serve(replies: Reply[]) {
  const seen: InternalAxiosRequestConfig[] = [];
  const adapter: AxiosAdapter = async (config) => {
    seen.push({ ...config, headers: new AxiosHeaders(config.headers) } as InternalAxiosRequestConfig);
    const reply = replies.shift() ?? { status: 200, data: {} };
    if (reply === 'network') throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config);
    if (reply === 'timeout') throw new AxiosError('timeout', AxiosError.ECONNABORTED, config);
    const response = { status: reply.status, statusText: '', data: reply.data ?? {}, headers: {}, config };
    if (reply.status >= 400) throw new AxiosError(`HTTP ${reply.status}`, 'ERR_BAD_RESPONSE', config, null, response);
    return response;
  };
  riotClient.defaults.adapter = adapter;
  return seen;
}

beforeEach(() => {
  mockRefresh.mockReset();
  mockSessions[PUUID] = { accessToken: 'token-A', entitlementsToken: 'ent-A' };
  mockSessions[PUUID_2] = { accessToken: 'token-B', entitlementsToken: 'ent-B' };
  useAuthStore.setState({
    accounts: {
      [PUUID]: { puuid: PUUID, gameName: 'A', tagLine: '1', shard: 'ap', addedAt: 1 },
      [PUUID_2]: { puuid: PUUID_2, gameName: 'B', tagLine: '2', shard: 'na', addedAt: 2 },
    },
    activePuuid: PUUID,
    puuid: PUUID,
    shard: 'ap',
    isAuthenticated: true,
  } as never);
});

describe('riotClient', () => {
  it('gắn token + khu vực của ĐÚNG tài khoản được ghim', async () => {
    const seen = serve([{ status: 200 }]);
    await riotClient.get('/store/v3/storefront/x', { _puuid: PUUID_2 });
    expect(seen[0].baseURL).toBe('https://pd.na.a.pvp.net');
    expect(seen[0].headers.get('Authorization')).toBe('Bearer token-B');
    expect(seen[0].headers.get('X-Riot-Entitlements-JWT')).toBe('ent-B');
  });

  it('401 → làm mới phiên một lần rồi gửi lại với token mới', async () => {
    mockRefresh.mockImplementation(async (puuid: string) => {
      mockSessions[puuid] = { accessToken: 'token-A2', entitlementsToken: 'ent-A2' };
    });
    const seen = serve([{ status: 401 }, { status: 200, data: { ok: 1 } }]);
    const res = await riotClient.get('/x');
    expect(res.data).toEqual({ ok: 1 });
    expect(mockRefresh).toHaveBeenCalledTimes(1);
    expect(seen[1].headers.get('Authorization')).toBe('Bearer token-A2');
  });

  it('401 lặp lại không thử mãi (chỉ làm mới phiên 1 lần)', async () => {
    mockRefresh.mockResolvedValue(undefined);
    serve([{ status: 401 }, { status: 401 }, { status: 200 }]);
    await expect(riotClient.get('/x')).rejects.toBeInstanceOf(AxiosError);
    expect(mockRefresh).toHaveBeenCalledTimes(1);
  });

  it('phiên hết hạn hẳn → ném SessionExpiredError', async () => {
    mockRefresh.mockRejectedValue(new SessionExpiredError('hết phiên'));
    serve([{ status: 401 }]);
    await expect(riotClient.get('/x')).rejects.toBeInstanceOf(SessionExpiredError);
  });

  it('400 (ClientVersion cũ sau patch) → lấy phiên bản mới rồi thử lại', async () => {
    const seen = serve([{ status: 400 }, { status: 200 }]);
    await riotClient.get('/x');
    expect(seen[0].headers.get('X-Riot-ClientVersion')).toBe('release-09.00-shipping-1-2000000');
    expect(seen[1].headers.get('X-Riot-ClientVersion')).toBe('release-10.00-shipping-1-3000000');
  });

  it('429 / 503 không tự thử lại (tránh dồn request vào API Riot)', async () => {
    const seen = serve([{ status: 429 }]);
    await expect(riotClient.get('/x')).rejects.toBeInstanceOf(AxiosError);
    expect(seen).toHaveLength(1);
  });
});

describe('describeRiotError — thông báo lỗi thân thiện', () => {
  const fail = async (reply: Reply) => {
    serve([reply]);
    return riotClient.get('/x').catch((e: unknown) => e);
  };
  it('429 → bị giới hạn', async () => {
    expect(describeRiotError(await fail({ status: 429 }))).toMatch(/giới hạn/);
  });
  it('503 / 502 → máy chủ Riot bảo trì / quá tải', async () => {
    expect(describeRiotError(await fail({ status: 503 }))).toMatch(/bảo trì/);
    expect(describeRiotError(await fail({ status: 502 }))).toMatch(/bảo trì/);
  });
  it('403 → tài khoản bị hạn chế / không có quyền', async () => {
    expect(describeRiotError(await fail({ status: 403 }))).toMatch(/hạn chế/);
  });
  it('404 → gợi ý kiểm tra khu vực', async () => {
    expect(describeRiotError(await fail({ status: 404 }))).toMatch(/khu vực/);
  });
  it('mất mạng / timeout', async () => {
    expect(describeRiotError(await fail('network'))).toMatch(/Không kết nối/);
    expect(describeRiotError(await fail('timeout'))).toMatch(/quá lâu|Không kết nối/);
  });
  it('lỗi từ valorant-api.com không bị báo nhầm là lỗi tài khoản / Riot bảo trì', () => {
    const err = new AxiosError('HTTP 503', 'ERR_BAD_RESPONSE', { url: 'https://valorant-api.com/v1/themes', headers: new AxiosHeaders() } as never, null, {
      status: 503,
      statusText: '',
      data: {},
      headers: {},
      config: {} as never,
    });
    const msg = describeRiotError(err);
    expect(msg).not.toMatch(/bảo trì|hạn chế/);
    expect(msg).toMatch(/dữ liệu game/);
  });
  it('không bao giờ chứa token trong thông báo', async () => {
    const msg = describeRiotError(await fail({ status: 500, data: { errorCode: 'X', message: 'Bearer token-A' } }));
    expect(msg).not.toMatch(/token-A|Bearer/);
  });
});
