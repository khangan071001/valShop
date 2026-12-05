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

/** ssid expired or was revoked — the user must sign in again in the WebView. */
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

/** Extract access_token / id_token from the hash (#) part of the redirect URL. */
export function parseTokensFromUrl(url: string): ParsedTokens | null {
  const hashIndex = url.indexOf('#');
  if (hashIndex === -1) return null;
  const params = new URLSearchParams(url.slice(hashIndex + 1));
  const accessToken = params.get('access_token');
  const idToken = params.get('id_token');
  if (!accessToken || !idToken) return null;
  return { accessToken, idToken, expiresIn: Number(params.get('expires_in')) || 3600 };
}

/** One-time nonce for each sign-in / session renewal (CSPRNG). */
export function createNonce(): string {
  return randomUUID();
}

/** Read the `nonce` claim from the id_token (JWT) payload. Does not verify the signature — only used to match the nonce. */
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

/** The id_token must carry the exact nonce the app just sent; otherwise the token is not from this sign-in session. */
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
 * Auto-detect the account's region (shard) via Riot PAS.
 * latam / br share the `na` shard.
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
 * Finish sign-in after the WebView redirects to playvalorant.com/opt_in#access_token=...
 * Save token + ssid to the Keychain and update the session state.
 */
export async function completeLogin(
  redirectUrl: string,
  nonce: string,
  shardOverride: Shard | null = null,
): Promise<void> {
  const tokens = parseTokensFromUrl(redirectUrl);
  if (!tokens) throw new Error(translate('Không đọc được token từ Riot. Vui lòng thử lại.'));
  // Token does not carry this sign-in's nonce (e.g. a URL injected with someone else's token) → reject.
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
  // An account whose session just expired is signing in again: reuse its region (if detection fails) and its old position.
  let remembered: { shard?: Shard; addedAt?: number } = {};
  try {
    remembered = JSON.parse(appStorage.getString(rememberKey(puuid)) ?? '{}');
  } catch {
    // ignore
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
    // Region the user picked on the sign-in screen > region auto-detected by Riot > default AP.
    shard: shardOverride ?? shard ?? (remembered.shard && SHARDS.includes(remembered.shard) ? remembered.shard : DEFAULT_SHARD),
    addedAt: remembered.addedAt,
  });
  appStorage.remove(rememberKey(puuid));

  // ssid is now in the Keychain → clear WebView cookies so the next "Add account" opens an empty sign-in form.
  await clearWebViewCookies();
}

/** Response of POST /api/v1/authorization. */
interface AuthorizationResponse {
  /** "response" = cookie still valid, has a token; "auth" = sign-in required again. */
  type?: string;
  response?: { parameters?: { uri?: string } };
  error?: string;
}

/** Get the new ssid value (if Riot rotated the cookie) from the Set-Cookie header. */
function readRotatedSsid(res: Response): string | null {
  const header = res.headers.get('set-cookie');
  const match = header?.match(/(?:^|[,;\s])ssid=([^;,\s]+)/);
  return match?.[1] ?? null;
}

/**
 * Silently renew the session using the ssid cookie (no WebView needed).
 *
 * Uses the JSON endpoint `POST /api/v1/authorization`: Riot returns the URL containing the token RIGHT IN the JSON.
 * The old approach (GET the authorize page and read the final URL) broke because playvalorant.com/opt_in redirects 307
 * to /vi-vn/opt_in and drops the #access_token part → the app lost its session after ~1 hour.
 * `credentials: 'omit'` so the OS does not overwrite the Cookie header with its own cookie store.
 */
async function reauthWithSsid(puuid: string, current: RiotSession): Promise<RiotSession> {
  let body: AuthorizationResponse;
  let rotatedSsid: string | null = null;
  const nonce = createNonce();
  // Don't let the request hang forever (notification checks run sequentially and would get stuck behind it).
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
    // Network / server error / timeout: not a session error, keep the token to retry later.
    throw new Error(translate('Không kết nối được tới máy chủ Riot.'));
  } finally {
    clearTimeout(timer);
  }

  // "auth" = Riot requires signing in again → ssid has expired / been revoked.
  if (body.type === 'auth' || body.error) throw new SessionExpiredError();
  const uri = body.response?.parameters?.uri;
  const tokens = uri ? parseTokensFromUrl(uri) : null;
  if (!tokens) throw new Error(translate('Không kết nối được tới máy chủ Riot.'));
  if (!idTokenMatchesNonce(tokens.idToken, nonce)) throw new Error(translate('Không kết nối được tới máy chủ Riot.'));

  const entitlementsToken = await fetchEntitlementsToken(tokens.accessToken);
  const next: RiotSession = {
    ...current,
    // Riot occasionally rotates the session cookie → save the new one to keep the session alive.
    ssid: rotatedSsid ?? current.ssid,
    accessToken: tokens.accessToken,
    idToken: tokens.idToken,
    entitlementsToken,
    expiresAt: Date.now() + tokens.expiresIn * 1000,
  };
  // User signed out while the session was refreshing → do NOT write the token back to the Keychain.
  if (!getAuthSnapshot().accounts[puuid]) throw new SessionExpiredError();
  await saveSession(puuid, next);
  return next;
}

const refreshing = new Map<string, Promise<RiotSession>>();

/** Tell the UI which account was just removed because its session expired (to show a notice). */
type ExpiredListener = (riotId: string) => void;
const expiredListeners = new Set<ExpiredListener>();
export function onSessionExpired(listener: ExpiredListener): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}
const rememberKey = (puuid: string) => `account.remember.${puuid}`;

/** Remove an expired-session account — coalesce concurrent calls (several requests failing at once) so it is reported only ONCE. */
const expiring = new Map<string, Promise<void>>();
function expireAccount(puuid: string): Promise<void> {
  const pending = expiring.get(puuid);
  if (pending) return pending;
  const task = (async () => {
    const account = getAuthSnapshot().accounts[puuid];
    if (!account) return; // already removed by an earlier call
    // Remember the account's region + position so signing in again restores it exactly (key contains the PUUID → deleted on manual sign-out).
    appStorage.set(rememberKey(puuid), JSON.stringify({ shard: account.shard, addedAt: account.addedAt }));
    await logout(puuid, { purgeData: false });
    // Session expired while the app is not open (background task) → nobody sees an in-app dialog → send a notification; tapping it signs in again.
    // 'inactive' (iOS: showing Face ID, Control Center…) still means the app is open on screen → use the dialog.
    const inBackground = AppState.currentState === 'background';
    if (inBackground) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load, only needed when running in the background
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
        // ignore
      }
    }
    // Last account's session expired (even in the background) → clear widget content so the old Riot ID/rank isn't exposed.
    if (Object.keys(getAuthSnapshot().accounts).length === 0) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- lazy load, avoids an import cycle
      (require('@/services/widgetSync') as typeof import('@/services/widgetSync')).clearShopWidget();
    }
    // In-app dialog only when the app is open (background already sent a notification — avoid notifying twice).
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
 * Refresh one account's session (single-flight per puuid): all requests hitting 401 at the same time
 * wait on a single renewal. If the ssid has expired → remove that account from the device.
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

/** Get a valid session; renew it first if the access_token is about to expire (< 2 minutes). */
export async function getValidSession(puuid?: string): Promise<RiotSession> {
  const id = resolvePuuid(puuid);
  const session = await loadSession(id);
  if (!session) {
    // Token is no longer in the Keychain (e.g. a backup restored onto a new device): remove the account so the user
    // signs in again instead of being stuck on a "session expired" error forever. Keep history data.
    await expireAccount(id);
    throw new SessionExpiredError();
  }
  if (session.expiresAt - Date.now() < 2 * 60 * 1000) return refreshSession(id);
  return session;
}

/**
 * Delete local data tied to the account (shop history, owned skins, match summaries, notification check marks)
 * so a shared device doesn't expose the data of someone who signed out.
 */
function purgeAccountData(puuid: string): void {
  for (const key of appStorage.getAllKeys()) {
    if (key.includes(puuid)) appStorage.remove(key);
  }
  // The in-memory copy must be cleared too — otherwise signing in again right away would show the just-deleted data.
  clearQueryMemo(puuid);
}

/** Sign out one account (default: the active account) — delete its Keychain tokens and its local data. */
export async function logout(puuid?: string, options: { purgeData?: boolean } = {}): Promise<void> {
  const id = puuid ?? getAuthSnapshot().activePuuid;
  if (!id) return;
  // Remove from the list FIRST: in-flight requests / session refreshes will see the account is gone and write nothing back.
  useAuthStore.getState().removeAccount(id);
  try {
    await clearSession(id);
  } catch {
    // Keychain failed to delete: still treat it as signed out (account removed from the list, memory cleared) —
    // don't throw so post-sign-out cleanup steps (widget, background tasks, cache) still run.
  } finally {
    // Even if token deletion failed, local data must still be deleted (the account is gone from the list, the user can't retry).
    // On automatic session expiry, KEEP history (signing in again continues it); only delete when the user signs out manually.
    if (options.purgeData ?? true) purgeAccountData(id);
    // Riot sign-in cookies must be cleared even if token deletion failed — otherwise the next sign-in goes straight back into the old account.
    if (getAccounts().length === 0) await clearWebViewCookies();
  }
}

/** Sign out of everything: delete all Keychain tokens, WebView cookies and the account list. */
export async function logoutAll(): Promise<void> {
  const puuids = getAccounts().map((a) => a.puuid);
  // Remove the list FIRST: in-flight requests won't write data back after it has been deleted.
  useAuthStore.getState().reset();
  try {
    await clearAllSessions(puuids);
  } catch {
    // Keychain failed to delete: still clean up local data and cookies below.
  } finally {
    puuids.forEach(purgeAccountData);
    await clearWebViewCookies();
  }
}
