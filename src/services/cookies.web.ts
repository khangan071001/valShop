/**
 * Bản web (chỉ dùng để xem thử giao diện trên trình duyệt): không có cookie WebView native,
 * nên không đăng nhập Riot được trên web.
 */
export async function readSsidCookie(): Promise<string | null> {
  return null;
}

export async function clearWebViewCookies(): Promise<void> {}
