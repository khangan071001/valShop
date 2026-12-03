import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { translate, useLanguageStore } from '@/i18n';
import { useCrosshairLibrary } from '@/services/crosshair';
import { appStorage } from '@/services/storage';
import { useAccessoryWishlistStore } from '@/store/useAccessoryWishlistStore';
import { useGoalStore } from '@/store/useGoalStore';
import { useShopRulesStore } from '@/store/useShopRulesStore';
import { useWishlistStore } from '@/store/useWishlistStore';

/**
 * Sao lưu / khôi phục dữ liệu người dùng (Pro) ra một file JSON để chuyển sang máy mới.
 * Dữ liệu trong app được mã hóa và gắn với máy, không theo bản sao lưu của hệ điều hành → cần chức năng này.
 *
 * KHÔNG bao giờ đưa vào file: token phiên Riot (nằm trong Keychain), danh sách tài khoản, khóa mã hóa.
 * Chỉ các khóa MMKV có tiền tố trong ALLOWED mới được ghi và được khôi phục.
 */
const ALLOWED = [
  'wishlist', // Yêu thích + cài đặt thông báo (zustand)
  'language', // Ngôn ngữ (zustand)
  'history:', // Lịch sử shop theo tài khoản
  'match:', // Tóm tắt trận đã lưu
  'matchdeep:', // Tóm tắt phân tích sâu
  'rrseason:', // RR cả mùa
  'goal', // Mục tiêu mua skin
  'nightMarket.revealed',
  'streak.days', // Chuỗi ngày mở app
  'shopRules', // Luật báo shop tùy chỉnh
  'accessoryWishlist', // Phụ kiện yêu thích
  'crosshairs', // Thư viện tâm ngắm
];

const FORMAT = 'valo-shop-tracker-backup';
const VERSION = 1;

interface BackupFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
}

/** Các store zustand được sao lưu (tên khóa MMKV → store) — để kiểm tra kiểu dữ liệu và nạp lại sau khi khôi phục. */
const STORES = {
  wishlist: useWishlistStore,
  language: useLanguageStore,
  goal: useGoalStore,
  shopRules: useShopRulesStore,
  accessoryWishlist: useAccessoryWishlistStore,
  crosshairs: useCrosshairLibrary,
} as const;

/**
 * File sửa tay / hỏng (vd. `"skinLevelUuids": null`) sẽ làm app lỗi mỗi lần mở → chỉ nhận giá trị là JSON hợp lệ,
 * và với store zustand thì mỗi trường phải cùng kiểu (mảng / chuỗi / số / true-false) với store hiện tại.
 */
const isStringArray = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');

/** Kiểm tra cấu trúc các khóa không phải store (lịch sử, chuỗi ngày, thẻ Chợ Đêm đã lật, trận đấu). */
function hasValidShape(key: string, v: unknown): boolean {
  if (key === 'streak.days' || key === 'nightMarket.revealed') return isStringArray(v);
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  if (key.startsWith('history:')) {
    // { "YYYY-MM-DD": { date, offers: [...] , ... } }
    return Object.values(v).every(
      (s) =>
        !!s &&
        typeof s === 'object' &&
        typeof (s as { date?: unknown }).date === 'string' &&
        Array.isArray((s as { offers?: unknown }).offers),
    );
  }
  return true;
}

function isValidValue(key: string, value: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    return false;
  }
  const store = STORES[key as keyof typeof STORES];
  if (!store) return hasValidShape(key, parsed);
  const state = (parsed as { state?: unknown } | null)?.state;
  if (!state || typeof state !== 'object' || Array.isArray(state)) return false;
  const current = store.getState() as unknown as Record<string, unknown>;
  return Object.entries(state).every(([field, v]) => {
    if (!(field in current) || typeof current[field] === 'function') return true; // trường thừa: zustand bỏ qua khi dùng
    const cur = current[field];
    if (Array.isArray(cur)) return Array.isArray(v);
    if (cur === null || typeof cur === 'object') return v === null || (typeof v === 'object' && !Array.isArray(v));
    return typeof v === typeof cur;
  });
}

/**
 * Lịch sử shop và chuỗi ngày: GỘP với dữ liệu đang có trên máy thay vì ghi đè — không mất những ngày máy này đã lưu
 * sau thời điểm sao lưu (kể cả hôm nay). Trùng ngày thì giữ bản trên máy (mới hơn).
 */
function mergeWithExisting(key: string, value: string): string {
  const current = appStorage.getString(key);
  if (!current) return value;
  try {
    if (key.startsWith('history:')) {
      return JSON.stringify({ ...(JSON.parse(value) as object), ...(JSON.parse(current) as object) });
    }
    if (key === 'streak.days' || key === 'nightMarket.revealed') {
      const a = JSON.parse(value) as unknown[];
      const b = JSON.parse(current) as unknown[];
      if (Array.isArray(a) && Array.isArray(b)) {
        const merged = [...new Set([...a, ...b])];
        return JSON.stringify(key === 'streak.days' ? merged.sort() : merged);
      }
    }
  } catch {
    // dữ liệu trên máy hỏng → dùng bản trong file
  }
  return value;
}

/** Khóa kết thúc bằng ':' là tiền tố (theo tài khoản); các khóa còn lại phải trùng khớp đúng. */
const isAllowed = (key: string) => ALLOWED.some((p) => (p.endsWith(':') ? key.startsWith(p) : key === p));

/** Tạo file sao lưu và mở bảng chia sẻ (lưu vào Tệp / Drive / gửi sang máy khác). Trả về số mục đã sao lưu. */
export async function exportBackup(): Promise<number> {
  const data: Record<string, string> = {};
  for (const key of appStorage.getAllKeys()) {
    if (!isAllowed(key)) continue;
    const value = appStorage.getString(key);
    if (value !== undefined) data[key] = value;
  }
  const backup: BackupFile = { format: FORMAT, version: VERSION, exportedAt: new Date().toISOString(), data };

  const date = backup.exportedAt.slice(0, 10);
  const file = new File(Paths.cache, `valo-shop-tracker-${date}.json`);
  file.create({ overwrite: true });
  await file.write(JSON.stringify(backup));

  if (!(await Sharing.isAvailableAsync())) throw new Error(translate('Thiết bị không hỗ trợ chia sẻ file.'));
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: translate('Lưu file sao lưu'),
  });
  return Object.keys(data).length;
}

/**
 * Chọn file sao lưu và ghi lại dữ liệu. Dữ liệu hiện có cùng khóa sẽ bị thay bằng bản trong file.
 * Trả về số mục đã khôi phục, hoặc null nếu người dùng hủy chọn file.
 */
export async function importBackup(): Promise<number | null> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json', 'text/plain', '*/*'] });
  if (picked.canceled) return null;

  let backup: BackupFile;
  try {
    backup = JSON.parse(await picked.result.text()) as BackupFile;
  } catch {
    throw new Error(translate('File không đúng định dạng sao lưu của Valo Shop Tracker.'));
  }
  if (backup?.format !== FORMAT || typeof backup.data !== 'object' || backup.data === null) {
    throw new Error(translate('File không đúng định dạng sao lưu của Valo Shop Tracker.'));
  }
  if (backup.version > VERSION) {
    throw new Error(translate('File được tạo bởi phiên bản app mới hơn. Hãy cập nhật app rồi thử lại.'));
  }

  let restored = 0;
  for (const [key, value] of Object.entries(backup.data)) {
    if (!isAllowed(key) || typeof value !== 'string' || !isValidValue(key, value)) continue;
    appStorage.set(key, mergeWithExisting(key, value));
    restored++;
  }
  // Nạp lại các store đang chạy từ dữ liệu vừa ghi (lịch sử shop tự cập nhật qua MMKV listener).
  await Promise.all(Object.values(STORES).map((s) => s.persist.rehydrate()));
  return restored;
}
