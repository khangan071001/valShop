import { create, isAxiosError, type AxiosError, type InternalAxiosRequestConfig } from 'axios';

import { getValidSession, refreshSession, SessionExpiredError } from '@/api/riotAuth';
import { valorantApi } from '@/api/valorantApi';
import { pdUrl, RIOT_CLIENT_PLATFORM } from '@/constants/riotHeaders';
import { translate } from '@/i18n';
import { getCachedRiotClientVersion } from '@/services/assetMapper';
import { appStorage } from '@/services/storage';
import { getAuthSnapshot } from '@/store/useAuthStore';

declare module 'axios' {
  interface AxiosRequestConfig {
    /** Call the API for a specific account (default: the active account). */
    _puuid?: string;
  }
  interface InternalAxiosRequestConfig {
    /** Already retried after refreshing the session (401). */
    _retriedAuth?: boolean;
    /** Already retried after updating ClientVersion (400). */
    _retriedVersion?: boolean;
  }
}

const CLIENT_VERSION_KEY = 'riot.clientVersion';

// ---------- X-Riot-ClientVersion ----------

let versionFetch: Promise<string> | null = null;

async function fetchLatestClientVersion(): Promise<string> {
  if (!versionFetch) {
    versionFetch = valorantApi
      .getVersion()
      .then((v) => {
        appStorage.set(CLIENT_VERSION_KEY, v.riotClientVersion);
        return v.riotClientVersion;
      })
      .finally(() => {
        versionFetch = null;
      });
  }
  return versionFetch;
}

/** Build number at the end of the version string (e.g. "release-09.10-shipping-12-2828584" → 2828584) for comparing old / new. */
const buildNumber = (v: string) => Number(/(\d+)\D*$/.exec(v)?.[1] ?? 0);

async function getClientVersion(): Promise<string> {
  // The saved version (from the most recent 400 error) and the one in game data (auto-updated every patch): use the NEWER one,
  // so an old saved version never permanently overrides the next patch's newer one.
  const stored = appStorage.getString(CLIENT_VERSION_KEY);
  const fromIndex = getCachedRiotClientVersion();
  if (stored && fromIndex) return buildNumber(fromIndex) > buildNumber(stored) ? fromIndex : stored;
  return stored ?? fromIndex ?? (await fetchLatestClientVersion());
}

// ---------- Axios instance ----------

/** Client for pd.{shard}.a.pvp.net — automatically attaches Riot's 4 required headers. */
export const riotClient = create({ timeout: 20_000 });

riotClient.interceptors.request.use(async (config) => {
  const { activePuuid, accounts } = getAuthSnapshot();
  // Pin the puuid on the request so the retry (401) still uses the right account even if the user just switched accounts.
  config._puuid = config._puuid ?? activePuuid ?? undefined;
  const account = config._puuid ? accounts[config._puuid] : undefined;
  const [session, clientVersion] = await Promise.all([getValidSession(config._puuid), getClientVersion()]);
  if (!config.baseURL) config.baseURL = pdUrl(account?.shard ?? getAuthSnapshot().shard);
  config.headers.set('Authorization', `Bearer ${session.accessToken}`);
  config.headers.set('X-Riot-Entitlements-JWT', session.entitlementsToken);
  config.headers.set('X-Riot-ClientVersion', clientVersion);
  config.headers.set('X-Riot-ClientPlatform', RIOT_CLIENT_PLATFORM);
  return config;
});

riotClient.interceptors.response.use(undefined, async (error: unknown) => {
  if (!isAxiosError(error) || !error.config) throw error;
  const config: InternalAxiosRequestConfig = error.config;
  const status = error.response?.status;

  // 401: access_token expired → silently renew with ssid, then rerun the request.
  if (status === 401 && !config._retriedAuth) {
    config._retriedAuth = true;
    await refreshSession(config._puuid); // throws SessionExpiredError if the ssid has expired
    return riotClient.request(config);
  }

  // 400: usually an outdated X-Riot-ClientVersion after a game update → fetch the new one and retry.
  if (status === 400 && !config._retriedVersion) {
    config._retriedVersion = true;
    const previous = config.headers.get('X-Riot-ClientVersion');
    const latest = await fetchLatestClientVersion().catch(() => null);
    if (latest && latest !== previous) return riotClient.request(config);
  }

  throw error;
});

/** Friendly error message (never contains tokens). */
export function describeRiotError(error: unknown): string {
  if (error instanceof SessionExpiredError) return error.message;
  if (isAxiosError(error)) {
    const axiosError = error as AxiosError<{ message?: string; errorCode?: string }>;
    const status = axiosError.response?.status;
    if (!axiosError.response) {
      return axiosError.code === 'ECONNABORTED'
        ? translate('Máy chủ Riot phản hồi quá lâu, thử lại sau.')
        : translate('Không kết nối được tới máy chủ Riot.');
    }
    // Error from valorant-api.com (skin / theme data) — not Riot's servers, not an account error.
    const host = `${axiosError.config?.baseURL ?? ''}${axiosError.config?.url ?? ''}`;
    if (!/pvp\.net|riotgames\.com/.test(host)) {
      return translate('Không tải được dữ liệu game, thử lại sau.');
    }
    if (status === 403) return translate('Riot từ chối truy cập — tài khoản có thể đang bị hạn chế hoặc cần đăng nhập lại.');
    if (status === 404) return translate('Không tìm thấy dữ liệu — kiểm tra lại khu vực (shard).');
    if (status === 429) return translate('Riot đang giới hạn yêu cầu, thử lại sau ít phút.');
    if (status !== undefined && status >= 500) return translate('Máy chủ Riot đang bảo trì hoặc quá tải, thử lại sau.');
    return translate('Lỗi Riot {status}{code}.', {
      status: status ?? '',
      code: axiosError.response.data?.errorCode ? ` (${axiosError.response.data.errorCode})` : '',
    });
  }
  return error instanceof Error ? error.message : translate('Đã xảy ra lỗi không xác định.');
}
