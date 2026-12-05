import * as Sentry from '@sentry/react-native';
import Constants from 'expo-constants';

import { appStorage } from '@/services/storage';

/**
 * Báo lỗi (crash) ẩn danh qua Sentry — để biết app lỗi ở đâu trên máy người dùng sau khi phát hành.
 *
 * Quyền riêng tư:
 * - Chỉ bật ở bản phát hành và khi có DSN (biến môi trường EXPO_PUBLIC_SENTRY_DSN lúc build). Không có DSN → tắt hẳn.
 * - Người dùng tắt được trong Cài đặt (có hiệu lực ngay: lỗi bị bỏ trước khi gửi).
 * - Không gửi Riot ID, PUUID, token, cookie, địa chỉ IP, ảnh chụp màn hình; mọi chuỗi đều được lọc trước khi gửi.
 */

const ENABLED_KEY = 'crashReports.enabled';
let started = false;

export function isCrashReportingEnabled(): boolean {
  return appStorage.getBoolean(ENABLED_KEY) !== false; // mặc định bật
}

export function setCrashReportingEnabled(enabled: boolean): void {
  appStorage.set(ENABLED_KEY, enabled);
  // Tắt: đóng hẳn SDK (cả phần native — crash native / ANR không đi qua beforeSend). Bật lại: khởi tạo ngay.
  if (enabled) initCrashReporting();
  else if (started) {
    started = false;
    Sentry.close().catch(() => undefined);
  }
}

// ---------- Lọc dữ liệu nhạy cảm ----------

const PATTERNS: [RegExp, string][] = [
  // Token dạng JWT (access_token, id_token, entitlements).
  [/eyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[jwt]'],
  // Header / tham số mang token hoặc cookie.
  [/(bearer\s+)[^\s"',;]+/gi, '$1[token]'],
  [/((?:access_token|id_token|token|ssid|clid|csid|tdid|sub|asid)=)[^&\s"';]+/gi, '$1[filtered]'],
  // PUUID / mọi UUID (trong URL API Riot, khóa lưu trữ…).
  [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '[id]'],
  // Riot ID dạng Tên#TAG: tên 3–16 ký tự (có thể có dấu cách, dấu kết hợp như tiếng Thái), tag 3–5 ký tự.
  // Có ranh giới hai đầu (không đứng sau chữ / số / dấu . /  _ -) để không ăn "color #fff" hay "index.bundle#L12".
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

/** Lọc đệ quy mọi chuỗi trong sự kiện; bỏ hẳn các trường header / cookie / người dùng. */
export function scrubValue<T>(value: T, depth = 0): T {
  // Quá sâu: thay bằng nhãn thay vì gửi nguyên (không lọc được thì không gửi).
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

/** Bỏ breadcrumb console (có thể chứa dữ liệu); lọc URL của breadcrumb mạng. */
export function scrubBreadcrumb(crumb: Sentry.Breadcrumb): Sentry.Breadcrumb | null {
  if (crumb.category === 'console') return null;
  return scrubValue(crumb);
}

// ---------- Khởi tạo ----------

export function initCrashReporting(): void {
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;
  // Người dùng đã tắt → không khởi tạo SDK (kể cả phần native).
  if (started || __DEV__ || !dsn || !isCrashReportingEnabled()) return;
  started = true;
  Sentry.init({
    dsn,
    release: `valo-shop-tracker@${Constants.expoConfig?.version ?? 'unknown'}`,
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    reportAccessibilityIdentifier: false,
    tracesSampleRate: 0, // chỉ báo lỗi, không đo hiệu năng
    enableAutoSessionTracking: false, // không gửi phiên sử dụng — chỉ gửi khi có lỗi
    maxBreadcrumbs: 30,
    beforeBreadcrumb: (crumb) => scrubBreadcrumb(crumb),
    beforeSend: (event) => (isCrashReportingEnabled() ? scrubValue(event) : null),
  });
}

/** Ghi nhận lỗi bắt được (vd. ErrorBoundary). Không làm gì nếu chưa khởi tạo. */
export function reportError(error: unknown): void {
  if (!started) return;
  Sentry.captureException(error);
}
