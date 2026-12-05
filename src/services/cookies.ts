import CookieManager from '@preeternal/react-native-cookie-manager';

import { RIOT_AUTH } from '@/constants/riotHeaders';

/**
 * Read the HttpOnly `ssid` cookie from WKHTTPCookieStore.
 * `iosCookieStore: 'webKit'` is equivalent to the old library's `true` parameter — required on iOS.
 */
export async function readSsidCookie(): Promise<string | null> {
  const cookies = await CookieManager.get(RIOT_AUTH.COOKIE_DOMAIN, { iosCookieStore: 'webKit' });
  return cookies.ssid?.value ?? null;
}

/** Clear WebView cookies (both WebKit & NSHTTPCookieStorage). Never throws. */
export async function clearWebViewCookies(): Promise<void> {
  try {
    await CookieManager.clearAllStores();
  } catch {
    // Don't block the main flow if clearing cookies fails.
  }
}
