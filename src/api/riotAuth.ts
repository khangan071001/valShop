import CookieManager from '@preeternal/react-native-cookie-manager';
import { create } from 'axios';

import { RIOT_AUTH, SHARDS, type Shard } from '@/constants/riotHeaders';
import { translate } from '@/i18n';
import { clearAllSessions, clearSession, loadSession, saveSession, type RiotSession } from '@/services/secureSession';
import { getAccounts, getAuthSnapshot, useAuthStore } from '@/store/useAuthStore';
import type { EntitlementsResponse, UserInfoResponse } from '@/types/riot';

/** ssid hết hạn hoặc bị thu hồi — người dùng phải đăng nhập lại trên WebView. */
export class SessionExpiredError extends Error {
  constructor(message = translate('Phiên Riot đã hết hạn, vui lòng đăng nhập lại.')) {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

const authHttp = create({ timeout: 15_000 });

export interface ParsedTokens {
  accessToken: string;
  idToken: string;
  expiresIn: number;
}

export function isRedirectUrl(url: string): boolean {
  return url.startsWith(RIOT_AUTH.REDIRECT_PREFIX);
}

/** Tách access_token / id_token từ phần hash (#) của URL chuyển hướng. */
export function parseTokensFromUrl(url: string): ParsedTokens | null {
  const hashIndex = url.indexOf('#');
  if (hashIndex === -1) return null;
  const params = new URLSearchParams(url.slice(hashIndex + 1));
  const accessToken = params.get('access_token');
  const idToken = params.get('id_token');
  if (!accessToken || !idToken) return null;
  return { accessToken, idToken, expiresIn: Number(params.get('expires_in')) || 3600 };
}

/**
 * Đọc cookie HttpOnly `ssid` từ WKHTTPCookieStore.
 * `iosCookieStore: 'webKit'` tương đương tham số `true` của thư viện cũ — bắt buộc trên iOS.
 */
export async function readSsidCookie(): Promise<string | null> {
  const cookies = await CookieManager.get(RIOT_AUTH.COOKIE_DOMAIN, { iosCookieStore: 'webKit' });
  return cookies.ssid?.value ?? null;
}

export async function fetchEntitlementsToken(accessToken: string): Promise<string> {
  const res = await authHttp.post<EntitlementsResponse>(
    RIOT_AUTH.ENTITLEMENTS_URL,
    {},
    { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' } },
  );
  return res.data.entitlements_token;
}

export async function fetchUserInfo(accessToken: string): Promise<UserInfoResponse> {
  const res = await authHttp.get<UserInfoResponse>(RIOT_AUTH.USERINFO_URL, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return res.data;
}

/**
 * Tự phát hiện khu vực (shard) của tài khoản qua Riot PAS.
 * latam / br dùng chung shard `na`.
 */
export async function detectShard(accessToken: string, idToken: string): Promise<Shard | null> {
  try {
    const res = await authHttp.put<{ affinities?: { live?: string } }>(
      'https://riot-geo.pas.si.riotgames.com/pas/v1/product/valorant',
      { id_token: idToken },
      { headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' } },
    );
    const live = res.data.affinities?.live;
    if (!live) return null;
    if (live === 'latam' || live === 'br') return 'na';
    return (SHARDS as readonly string[]).includes(live) ? (live as Shard) : null;
  } catch {
    return null;
  }
}

/**
 * Hoàn tất đăng nhập sau khi WebView chuyển hướng tới playvalorant.com/opt_in#access_token=...
 * Lưu token + ssid vào Keychain và cập nhật trạng thái phiên.
 */
export async function completeLogin(redirectUrl: string): Promise<void> {
  const tokens = parseTokensFromUrl(redirectUrl);
  if (!tokens) throw new Error(translate('Không đọc được token từ Riot. Vui lòng thử lại.'));

  const ssid = await readSsidCookie();
  if (!ssid) throw new Error(translate('Không đọc được cookie phiên (ssid). Vui lòng thử lại.'));

  const [entitlementsToken, userInfo, shard] = await Promise.all([
    fetchEntitlementsToken(tokens.accessToken),
    fetchUserInfo(tokens.accessToken),
    detectShard(tokens.accessToken, tokens.idToken),
  ]);

  const puuid = userInfo.sub;
  await saveSession(puuid, {
    accessToken: tokens.accessToken,
    idToken: tokens.idToken,
    entitlementsToken,
    ssid,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  });

  useAuthStore.getState().setSession({
    puuid,
    gameName: userInfo.acct?.game_name ?? null,
    tagLine: userInfo.acct?.tag_line ?? null,
    shard: shard ?? getAuthSnapshot().shard,
  });

  // ssid đã nằm trong Keychain → xóa cookie WebView để lần "Thêm tài khoản" sau mở form đăng nhập trống.
  await clearWebViewCookies();
}

async function clearWebViewCookies(): Promise<void> {
  try {
    await CookieManager.clearAllStores();
  } catch {
    // Không chặn luồng chính nếu xóa cookie lỗi.
  }
}

/**
 * Gia hạn phiên ngầm bằng cookie ssid (không cần WebView).
 * `credentials: 'omit'` để iOS không ghi đè header Cookie bằng cookie store của hệ thống.
 */
async function reauthWithSsid(puuid: string, current: RiotSession): Promise<RiotSession> {
  let finalUrl: string;
  try {
    const res = await fetch(RIOT_AUTH.AUTHORIZE_URL, {
      method: 'GET',
      credentials: 'omit',
      headers: {
        Cookie: `ssid=${current.ssid}`,
        'User-Agent': 'Mozilla/5.0',
      },
    });
    finalUrl = res.url;
  } catch {
    // Lỗi mạng: không phải lỗi phiên, giữ nguyên token để thử lại sau.
    throw new Error(translate('Không kết nối được tới máy chủ Riot.'));
  }

  const tokens = parseTokensFromUrl(finalUrl);
  if (!tokens) throw new SessionExpiredError();

  const entitlementsToken = await fetchEntitlementsToken(tokens.accessToken);
  const next: RiotSession = {
    ...current,
    accessToken: tokens.accessToken,
    idToken: tokens.idToken,
    entitlementsToken,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  };
  await saveSession(puuid, next);
  return next;
}

const refreshing = new Map<string, Promise<RiotSession>>();

function resolvePuuid(puuid?: string): string {
  const id = puuid ?? getAuthSnapshot().activePuuid;
  if (!id) throw new SessionExpiredError(translate('Chưa đăng nhập tài khoản Riot.'));
  return id;
}

/**
 * Làm mới phiên của một tài khoản (single-flight theo puuid): mọi request gặp 401 cùng lúc
 * sẽ chờ chung một lần gia hạn. Nếu ssid hết hạn → xóa tài khoản đó khỏi thiết bị.
 */
export function refreshSession(puuid?: string): Promise<RiotSession> {
  const id = resolvePuuid(puuid);
  const pending = refreshing.get(id);
  if (pending) return pending;
  const task = (async () => {
    const current = await loadSession(id);
    if (!current) {
      await logout(id);
      throw new SessionExpiredError();
    }
    try {
      return await reauthWithSsid(id, current);
    } catch (err) {
      if (err instanceof SessionExpiredError) await logout(id);
      throw err;
    }
  })().finally(() => {
    refreshing.delete(id);
  });
  refreshing.set(id, task);
  return task;
}

/** Lấy phiên hợp lệ; tự gia hạn trước nếu access_token sắp hết hạn (< 2 phút). */
export async function getValidSession(puuid?: string): Promise<RiotSession> {
  const id = resolvePuuid(puuid);
  const session = await loadSession(id);
  if (!session) throw new SessionExpiredError();
  if (session.expiresAt - Date.now() < 2 * 60 * 1000) return refreshSession(id);
  return session;
}

/** Đăng xuất một tài khoản (mặc định: tài khoản đang dùng) — xóa token Keychain của tài khoản đó. */
export async function logout(puuid?: string): Promise<void> {
  const id = puuid ?? getAuthSnapshot().activePuuid;
  if (!id) return;
  await clearSession(id);
  useAuthStore.getState().removeAccount(id);
  if (getAccounts().length === 0) await clearWebViewCookies();
}

/** Đăng xuất tất cả: xóa mọi token Keychain, cookie WebView và danh sách tài khoản. */
export async function logoutAll(): Promise<void> {
  await clearAllSessions(getAccounts().map((a) => a.puuid));
  await clearWebViewCookies();
  useAuthStore.getState().reset();
}
