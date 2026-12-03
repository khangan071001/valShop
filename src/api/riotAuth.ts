import { create } from 'axios';
import { randomUUID } from 'expo-crypto';
import { AppState } from 'react-native';

import { DEFAULT_SHARD, RIOT_AUTH, SHARDS, type Shard } from '@/constants/riotHeaders';
import { translate } from '@/i18n';
import { clearWebViewCookies, readSsidCookie } from '@/services/cookies';
import { clearQueryMemo } from '@/services/queryCache';
import { appStorage } from '@/services/storage';
import { clearAllSessions, clearSession, loadSession, saveSession, type RiotSession } from '@/services/secureSession';
import { formatRiotId, getAccounts, getAuthSnapshot, useAuthStore } from '@/store/useAuthStore';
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

/** Nonce dùng một lần cho mỗi lần đăng nhập / gia hạn phiên (CSPRNG). */
export function createNonce(): string {
  return randomUUID();
}

/** Đọc claim `nonce` trong phần payload của id_token (JWT). Không xác minh chữ ký — chỉ để đối chiếu nonce. */
function readIdTokenNonce(idToken: string): string | null {
  try {
    const part = idToken.split('.')[1];
    if (!part) return null;
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(part.length / 4) * 4, '=');
    const claims = JSON.parse(atob(b64)) as { nonce?: unknown };
    return typeof claims.nonce === 'string' ? claims.nonce : null;
  } catch {
    return null;
  }
}

/** id_token phải mang đúng nonce app vừa gửi; nếu không, token không phải từ phiên đăng nhập này. */
export function idTokenMatchesNonce(idToken: string, nonce: string): boolean {
  return readIdTokenNonce(idToken) === nonce;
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
export async function completeLogin(
  redirectUrl: string,
  nonce: string,
  shardOverride: Shard | null = null,
): Promise<void> {
  const tokens = parseTokensFromUrl(redirectUrl);
  if (!tokens) throw new Error(translate('Không đọc được token từ Riot. Vui lòng thử lại.'));
  // Token không mang nonce của lần đăng nhập này (vd. URL bị chèn token của người khác) → từ chối.
  if (!idTokenMatchesNonce(tokens.idToken, nonce)) {
    throw new Error(translate('Không đọc được token từ Riot. Vui lòng thử lại.'));
  }

  const ssid = await readSsidCookie();
  if (!ssid) throw new Error(translate('Không đọc được cookie phiên (ssid). Vui lòng thử lại.'));

  const [entitlementsToken, userInfo, shard] = await Promise.all([
    fetchEntitlementsToken(tokens.accessToken),
    fetchUserInfo(tokens.accessToken),
    detectShard(tokens.accessToken, tokens.idToken),
  ]);

  const puuid = userInfo.sub;
  // Tài khoản vừa hết phiên được đăng nhập lại: dùng lại khu vực (nếu không dò được) và thứ tự cũ.
  let remembered: { shard?: Shard; addedAt?: number } = {};
  try {
    remembered = JSON.parse(appStorage.getString(rememberKey(puuid)) ?? '{}');
  } catch {
    // bỏ qua
  }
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
    // Khu vực người dùng chọn trên màn đăng nhập > khu vực Riot tự phát hiện > mặc định AP.
    shard: shardOverride ?? shard ?? (remembered.shard && SHARDS.includes(remembered.shard) ? remembered.shard : DEFAULT_SHARD),
    addedAt: remembered.addedAt,
  });
  appStorage.remove(rememberKey(puuid));

  // ssid đã nằm trong Keychain → xóa cookie WebView để lần "Thêm tài khoản" sau mở form đăng nhập trống.
  await clearWebViewCookies();
}

/** Phản hồi của POST /api/v1/authorization. */
interface AuthorizationResponse {
  /** "response" = cookie còn hiệu lực, có token; "auth" = cần đăng nhập lại. */
  type?: string;
  response?: { parameters?: { uri?: string } };
  error?: string;
}

/** Lấy giá trị ssid mới (nếu Riot xoay cookie) từ header Set-Cookie. */
function readRotatedSsid(res: Response): string | null {
  const header = res.headers.get('set-cookie');
  const match = header?.match(/(?:^|[,;\s])ssid=([^;,\s]+)/);
  return match?.[1] ?? null;
}

/**
 * Gia hạn phiên ngầm bằng cookie ssid (không cần WebView).
 *
 * Dùng endpoint JSON `POST /api/v1/authorization`: Riot trả URL chứa token NGAY TRONG JSON.
 * Cách cũ (GET trang authorize rồi đọc URL cuối) hỏng vì playvalorant.com/opt_in tự chuyển hướng 307
 * sang /vi-vn/opt_in và làm mất phần #access_token → app mất phiên sau ~1 giờ.
 * `credentials: 'omit'` để hệ điều hành không ghi đè header Cookie bằng cookie store của nó.
 */
async function reauthWithSsid(puuid: string, current: RiotSession): Promise<RiotSession> {
  let body: AuthorizationResponse;
  let rotatedSsid: string | null = null;
  const nonce = createNonce();
  // Không để request treo mãi (các lần kiểm tra thông báo chạy nối tiếp sẽ bị kẹt theo).
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    const res = await fetch(RIOT_AUTH.AUTHORIZATION_API_URL, {
      method: 'POST',
      signal: controller.signal,
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Cookie: `ssid=${current.ssid}`,
        'User-Agent': 'Mozilla/5.0',
      },
      body: JSON.stringify({ ...RIOT_AUTH.AUTHORIZATION_BODY, nonce }),
    });
    if (res.status === 400 || res.status === 401 || res.status === 403) throw new SessionExpiredError();
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    rotatedSsid = readRotatedSsid(res);
    body = (await res.json()) as AuthorizationResponse;
  } catch (err) {
    if (err instanceof SessionExpiredError) throw err;
    // Lỗi mạng / máy chủ / quá thời gian: không phải lỗi phiên, giữ nguyên token để thử lại sau.
    throw new Error(translate('Không kết nối được tới máy chủ Riot.'));
  } finally {
    clearTimeout(timer);
  }

  // "auth" = Riot yêu cầu đăng nhập lại → ssid đã hết hạn / bị thu hồi.
  if (body.type === 'auth' || body.error) throw new SessionExpiredError();
  const uri = body.response?.parameters?.uri;
  const tokens = uri ? parseTokensFromUrl(uri) : null;
  if (!tokens) throw new Error(translate('Không kết nối được tới máy chủ Riot.'));
  if (!idTokenMatchesNonce(tokens.idToken, nonce)) throw new Error(translate('Không kết nối được tới máy chủ Riot.'));

  const entitlementsToken = await fetchEntitlementsToken(tokens.accessToken);
  const next: RiotSession = {
    ...current,
    // Riot thỉnh thoảng xoay cookie phiên → lưu bản mới để phiên sống tiếp.
    ssid: rotatedSsid ?? current.ssid,
    accessToken: tokens.accessToken,
    idToken: tokens.idToken,
    entitlementsToken,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  };
  // Người dùng đăng xuất trong lúc đang làm mới phiên → KHÔNG ghi token trở lại Keychain.
  if (!getAuthSnapshot().accounts[puuid]) throw new SessionExpiredError();
  await saveSession(puuid, next);
  return next;
}

const refreshing = new Map<string, Promise<RiotSession>>();

/** Báo cho giao diện biết tài khoản nào vừa bị gỡ vì phiên hết hạn (để hiện thông báo). */
type ExpiredListener = (riotId: string) => void;
const expiredListeners = new Set<ExpiredListener>();
export function onSessionExpired(listener: ExpiredListener): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}
const rememberKey = (puuid: string) => `account.remember.${puuid}`;

/** Gỡ tài khoản hết phiên — gộp các lần gọi trùng lúc (nhiều request cùng hỏng) để chỉ báo MỘT lần. */
const expiring = new Map<string, Promise<void>>();
function expireAccount(puuid: string): Promise<void> {
  const pending = expiring.get(puuid);
  if (pending) return pending;
  const task = (async () => {
    const account = getAuthSnapshot().accounts[puuid];
    if (!account) return; // đã gỡ bởi lần gọi trước
    // Nhớ khu vực + thứ tự của tài khoản để đăng nhập lại thì khôi phục y như cũ (khóa chứa PUUID → tự xóa khi tự đăng xuất).
    appStorage.set(rememberKey(puuid), JSON.stringify({ shard: account.shard, addedAt: account.addedAt }));
    await logout(puuid, { purgeData: false });
    // Hết phiên lúc app không mở (tác vụ nền) → không ai thấy hộp thoại trong app → gửi thông báo, bấm vào là đăng nhập lại.
    // 'inactive' (iOS: đang hiện Face ID, Control Center…) vẫn là app đang mở trên màn hình → dùng hộp thoại.
    const inBackground = AppState.currentState === 'background';
    if (inBackground) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lười, chỉ cần khi chạy nền
        const Notifications = require('expo-notifications') as typeof import('expo-notifications');
        await Notifications.scheduleNotificationAsync({
          content: {
            title: translate('Phiên đăng nhập đã hết hạn'),
            body: translate('{account} cần đăng nhập lại để tiếp tục nhận thông báo shop.', { account: formatRiotId(account) }),
            data: { url: '/login' },
          },
          trigger: null,
        });
      } catch {
        // bỏ qua
      }
    }
    // Tài khoản cuối cùng hết phiên (kể cả lúc chạy nền) → xóa nội dung widget, không để lộ Riot ID/rank cũ.
    if (Object.keys(getAuthSnapshot().accounts).length === 0) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- nạp lười, tránh vòng import
      (require('@/services/widgetSync') as typeof import('@/services/widgetSync')).clearShopWidget();
    }
    // Hộp thoại trong app chỉ khi app đang mở (chạy nền đã có thông báo — tránh báo hai lần).
    if (!inBackground) expiredListeners.forEach((l) => l(formatRiotId(account)));
  })().finally(() => expiring.delete(puuid));
  expiring.set(puuid, task);
  return task;
}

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
      await expireAccount(id);
      throw new SessionExpiredError();
    }
    try {
      return await reauthWithSsid(id, current);
    } catch (err) {
      if (err instanceof SessionExpiredError) await expireAccount(id);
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
  if (!session) {
    // Token không còn trong Keychain (vd. khôi phục bản sao lưu sang máy mới): gỡ tài khoản để người dùng
    // đăng nhập lại thay vì kẹt ở lỗi "phiên hết hạn" mãi mãi. Giữ dữ liệu lịch sử.
    await expireAccount(id);
    throw new SessionExpiredError();
  }
  if (session.expiresAt - Date.now() < 2 * 60 * 1000) return refreshSession(id);
  return session;
}

/**
 * Xóa dữ liệu cục bộ gắn với tài khoản (lịch sử shop, skin sở hữu, tóm tắt trận, mốc kiểm tra thông báo)
 * để máy dùng chung không lộ dữ liệu của người đã đăng xuất.
 */
function purgeAccountData(puuid: string): void {
  for (const key of appStorage.getAllKeys()) {
    if (key.includes(puuid)) appStorage.remove(key);
  }
  // Bản đã đọc trong bộ nhớ cũng phải xóa — không thì đăng nhập lại ngay sẽ thấy dữ liệu cũ vừa bị xóa.
  clearQueryMemo(puuid);
}

/** Đăng xuất một tài khoản (mặc định: tài khoản đang dùng) — xóa token Keychain và dữ liệu cục bộ của tài khoản đó. */
export async function logout(puuid?: string, options: { purgeData?: boolean } = {}): Promise<void> {
  const id = puuid ?? getAuthSnapshot().activePuuid;
  if (!id) return;
  // Gỡ khỏi danh sách TRƯỚC: request / làm mới phiên đang chạy dở sẽ thấy tài khoản không còn và không ghi lại gì.
  useAuthStore.getState().removeAccount(id);
  try {
    await clearSession(id);
  } catch {
    // Keychain lỗi khi xóa: vẫn coi là đã đăng xuất (tài khoản đã gỡ khỏi danh sách, bộ nhớ đã xóa) —
    // không ném lỗi ra ngoài để các bước dọn dẹp sau đăng xuất (widget, tác vụ nền, cache) vẫn chạy.
  } finally {
    // Xóa token lỗi thì vẫn phải xóa dữ liệu cục bộ (tài khoản đã biến khỏi danh sách, người dùng không thử lại được).
    // Phiên hết hạn tự động thì GIỮ lịch sử (đăng nhập lại sẽ thấy tiếp); chỉ xóa khi người dùng tự đăng xuất.
    if (options.purgeData ?? true) purgeAccountData(id);
    // Cookie đăng nhập Riot cũng phải xóa dù xóa token lỗi — không thì lần đăng nhập sau tự vào lại tài khoản cũ.
    if (getAccounts().length === 0) await clearWebViewCookies();
  }
}

/** Đăng xuất tất cả: xóa mọi token Keychain, cookie WebView và danh sách tài khoản. */
export async function logoutAll(): Promise<void> {
  const puuids = getAccounts().map((a) => a.puuid);
  // Gỡ danh sách TRƯỚC: request đang chạy dở sẽ không ghi lại dữ liệu sau khi đã xóa.
  useAuthStore.getState().reset();
  try {
    await clearAllSessions(puuids);
  } catch {
    // Keychain lỗi khi xóa: vẫn dọn dữ liệu cục bộ và cookie bên dưới.
  } finally {
    puuids.forEach(purgeAccountData);
    await clearWebViewCookies();
  }
}
