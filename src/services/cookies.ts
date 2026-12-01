import CookieManager from '@preeternal/react-native-cookie-manager';

import { RIOT_AUTH } from '@/constants/riotHeaders';

/**
 * Đọc cookie HttpOnly `ssid` từ WKHTTPCookieStore.
 * `iosCookieStore: 'webKit'` tương đương tham số `true` của thư viện cũ — bắt buộc trên iOS.
 */
export async function readSsidCookie(): Promise<string | null> {
  const cookies = await CookieManager.get(RIOT_AUTH.COOKIE_DOMAIN, { iosCookieStore: 'webKit' });
  return cookies.ssid?.value ?? null;
}

/** Xóa cookie WebView (cả WebKit & NSHTTPCookieStorage). Không bao giờ ném lỗi. */
export async function clearWebViewCookies(): Promise<void> {
  try {
    await CookieManager.clearAllStores();
  } catch {
    // Không chặn luồng chính nếu xóa cookie lỗi.
  }
}
