/**
 * Web build (only for previewing the UI in a browser): there's no native WebView cookie store,
 * so Riot sign-in doesn't work on web.
 */
export async function readSsidCookie(): Promise<string | null> {
  return null;
}

export async function clearWebViewCookies(): Promise<void> {}
