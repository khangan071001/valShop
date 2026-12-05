import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

import { appStorage } from '@/services/storage';

/**
 * Anonymous crash reporting via Sentry — to learn where the app fails on users' devices after release.
 *
 * Privacy:
 * - Only enabled in release builds with a DSN (EXPO_PUBLIC_SENTRY_DSN env var at build time). No DSN → fully off.
 * - Users can turn it off in Settings (takes effect immediately: errors are dropped before sending).
 * - Never sends Riot ID, PUUID, tokens, cookies, IP addresses or screenshots; every string is scrubbed before sending.
 */

const ENABLED_KEY = 'crashReports.enabled';
let started = false;

export function isCrashReportingEnabled(): boolean {
  return appStorage.getBoolean(ENABLED_KEY) !== false; // on by default
}

export function setCrashReportingEnabled(enabled: boolean): void {
  appStorage.set(ENABLED_KEY, enabled);
  // Off: fully close the SDK (native side too — native crashes / ANRs don't go through beforeSend). On again: init immediately.
  if (enabled) initCrashReporting();
  else if (started) {
    started = false;
    Sentry.close().catch(() => undefined);
  }
}

// ---------- Sensitive data scrubbing ----------

const PATTERNS: [RegExp, string][] = [
  // JWT tokens (access_token, id_token, entitlements).
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt]'],
  // Headers / params carrying tokens or cookies.
  [/(bearer\s+)[^\s"',;]+/gi, '$1[token]'],
  [/((?:access_token|id_token|token|ssid|clid|csid|tdid|sub|asid)=)[^&\s"';]+/gi, '$1[filtered]'],
  // PUUIDs / any UUID (in Riot API URLs, storage keys…).
  [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]'],
  // Riot IDs like Name#TAG: name 3–16 chars (may contain spaces, combining marks as in Thai), tag 3–5 chars.
  // Bounded on both ends (not preceded by a letter / digit / . /  _ -) so it doesn't match "color #fff" or "index.bundle#L12".
  [
    /(?<![\p{L}\p{M}\p{N}./\\_-])[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ]{1,14}[\p{L}\p{M}\p{N}]#[\p{L}\p{M}\p{N}]{3,5}(?![\p{L}\p{M}\p{N}])/gu,
    '[riot-id]',
  ],
  // Email.
  [/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]'],
];

export function scrubString(value: string): string {
  return PATTERNS.reduce((s, [re, rep]) => s.replace(re, rep), value);
}

const DROP_KEYS = new Set(['headers', 'cookies', 'authorization', 'user', 'ip_address', 'server_name']);

/** Recursively scrub every string in the event; drop header / cookie / user fields entirely. */
export function scrubValue<T>(value: T, depth = 0): T {
  // Too deep: replace with a label instead of sending as-is (if it can't be scrubbed, don't send it).
  if (depth > 8) return '[depth]' as T;
  if (typeof value === 'string') return scrubString(value) as T;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1)) as T;
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (DROP_KEYS.has(k.toLowerCase())) continue;
      out[k] = scrubValue(v, depth + 1);
    }
    return out as T;
  }
  return value;
}

/** Drop console breadcrumbs (may contain data); scrub network breadcrumb URLs. */
export function scrubBreadcrumb(crumb: Sentry.Breadcrumb): Sentry.Breadcrumb | null {
  if (crumb.category === 'console') return null;
  return scrubValue(crumb);
}

// ---------- Initialization ----------

export function initCrashReporting(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  // User turned it off → don't init the SDK (native side included).
  if (started || __DEV__ || !dsn || !isCrashReportingEnabled()) return;
  started = true;
  Sentry.init({
    dsn,
    release: `valo-shop-tracker@${Constants.expoConfig?.version ?? 'unknown'}`,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    reportAccessibilityIdentifier: false,
    tracesSampleRate: 0, // errors only, no performance tracing
    enableAutoSessionTracking: false, // don't send usage sessions — only send on errors
    maxBreadcrumbs: 30,
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    beforeSend: (event) => (isCrashReportingEnabled() ? scrubValue(event) : null),
  });
}

/** Report a caught error (e.g. ErrorBoundary). No-op if not initialized. */
export function reportError(error: unknown): void {
  if (!started) return;
  Sentry.captureException(error);
}
