/**
 * X-Riot-ClientPlatform (Base64 of JSON):
 * { "platformType": "PC", "platformOS": "Windows",
 *   "platformOSVersion": "10.0.19042.1.256.64bit", "platformChipset": "Unknown" }
 */
export const RIOT_CLIENT_PLATFORM =
  'ew0KCSJwbGF0Zm9ybVR5cGUiOiAiUEMiLA0KCSJwbGF0Zm9ybU9TIjogIldpbmRvd3MiLA0KCSJwbGF0Zm9ybU9TVmVyc2lvbiI6ICIxMC4wLjE5MDQyLjEuMjU2LjY0Yml0IiwNCgkicGxhdGZvcm1DaGlwc2V0IjogIlVua25vd24iDQp9';

export const SHARDS = ['ap', 'na', 'eu', 'kr'] as const;
export type Shard = (typeof SHARDS)[number];
export const DEFAULT_SHARD: Shard = 'ap';

export const SHARD_LABEL: Record<Shard, string> = {
  ap: 'Châu Á - TBD (Việt Nam)',
  na: 'Bắc Mỹ',
  eu: 'Châu Âu',
  kr: 'Hàn Quốc',
};

/** Base URL for the PD APIs (Storefront, Wallet, Loadout, MMR). */
export const pdUrl = (shard: Shard) => `https://pd.${shard}.a.pvp.net`;

export const RIOT_AUTH = {
  /** Riot login page (a random `&nonce=` is added by `authorizeUrl`). */
  AUTHORIZE_BASE_URL:
    'https://auth.riotgames.com/authorize?redirect_uri=https%3A%2F%2Fplayvalorant.com%2Fopt_in&client_id=play-valorant-web-prod&response_type=token%20id_token&scope=account%20openid',
  REDIRECT_PREFIX: 'https://playvalorant.com/opt_in',
  /** JSON endpoint to refresh the session with the ssid cookie (token is in the JSON, no redirect). */
  AUTHORIZATION_API_URL: 'https://auth.riotgames.com/api/v1/authorization',
  AUTHORIZATION_BODY: {
    client_id: 'play-valorant-web-prod',
    redirect_uri: 'https://playvalorant.com/opt_in',
    response_type: 'token id_token',
    scope: 'account openid',
  },
  COOKIE_DOMAIN: 'https://auth.riotgames.com',
  ENTITLEMENTS_URL: 'https://entitlements.auth.riotgames.com/api/token/v1',
  USERINFO_URL: 'https://auth.riotgames.com/userinfo',
} as const;

/** Login page URL with a one-time nonce (prevents binding someone else's session — login CSRF). */
export const authorizeUrl = (nonce: string) => `${RIOT_AUTH.AUTHORIZE_BASE_URL}&nonce=${encodeURIComponent(nonce)}`;

/** iOS Mobile Safari User-Agent so Riot / VNG / 2FA pages render properly. */
export const IOS_SAFARI_USER_AGENT =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
