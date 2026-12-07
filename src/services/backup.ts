import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { translate, useLanguageStore } from '@/i18n';
import { useCrosshairLibrary } from '@/services/crosshair';
import { MAX_STORED_MATCHES } from '@/services/mmrHistory';
import { appStorage } from '@/services/storage';
import { useAccessoryWishlistStore } from '@/store/useAccessoryWishlistStore';
import { useGoalStore } from '@/store/useGoalStore';
import { useShopRulesStore } from '@/store/useShopRulesStore';
import { useWishlistStore } from '@/store/useWishlistStore';

/**
 * Back up / restore user data (Pro) to a JSON file for moving to a new device.
 * In-app data is encrypted and tied to the device, not included in OS backups → this feature is needed.
 *
 * NEVER put into the file: Riot session tokens (stored in Keychain), the account list, encryption keys.
 * Only MMKV keys with a prefix in ALLOWED are written and restored.
 */
const ALLOWED = [
  'wishlist', // Wishlist + notification settings (zustand)
  'language', // Language (zustand)
  'history:', // Shop history per account
  'match:', // Saved match summaries
  'matchdeep:', // Deep analysis summaries
  'rrseason:', // Full-season RR
  'mmrmatches:', // Ranked RR updates for the MMR (Elo) trend
  'goal', // Skin purchase goals
  'nightMarket.revealed',
  'streak.days', // App-open day streak
  'shopRules', // Custom shop alert rules
  'accessoryWishlist', // Accessory wishlist
  'crosshairs', // Crosshair library
];

const FORMAT = 'valo-shop-tracker-backup';
const VERSION = 1;

interface BackupFile {
  format: typeof FORMAT;
  version: number;
  exportedAt: string;
  data: Record<string, string>;
}

/** Zustand stores that are backed up (MMKV key name → store) — to validate data types and rehydrate after restoring. */
const STORES = {
  wishlist: useWishlistStore,
  language: useLanguageStore,
  goal: useGoalStore,
  shopRules: useShopRulesStore,
  accessoryWishlist: useAccessoryWishlistStore,
  crosshairs: useCrosshairLibrary,
} as const;

/**
 * A hand-edited / corrupted file (e.g. `"skinLevelUuids": null`) would crash the app on every launch → only accept valid JSON values,
 * and for zustand stores each field must have the same type (array / string / number / true-false) as the current store.
 */
const isStringArray = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isMatchUpdateArray = (v: unknown) =>
  Array.isArray(v) &&
  v.every((x) => !!x && typeof x === 'object' && !Array.isArray(x) && typeof (x as { MatchID?: unknown }).MatchID === 'string');

/** Validate the structure of non-store keys (history, day streak, revealed Night Market cards, matches). */
function hasValidShape(key: string, v: unknown): boolean {
  if (key === 'streak.days' || key === 'nightMarket.revealed') return isStringArray(v);
  if (key.startsWith('rrseason:') || key.startsWith('mmrmatches:')) return isMatchUpdateArray(v);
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
    if (!(field in current) || typeof current[field] === 'function') return true; // extra field: zustand ignores it when used
    const cur = current[field];
    if (Array.isArray(cur)) return Array.isArray(v);
    if (cur === null || typeof cur === 'object') return v === null || (typeof v === 'object' && !Array.isArray(v));
    return typeof v === typeof cur;
  });
}

/**
 * Shop history and day streak: MERGE with the data already on the device instead of overwriting — don't lose days this device
 * saved after the backup was made (including today). On the same day, keep the device's copy (newer).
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
    if (key.startsWith('rrseason:') || key.startsWith('mmrmatches:')) {
      const a = JSON.parse(value) as { MatchID: string; MatchStartTime?: number }[];
      const b = JSON.parse(current) as { MatchID: string; MatchStartTime?: number }[];
      if (Array.isArray(a) && Array.isArray(b)) {
        const byId = new Map<string, { MatchID: string; MatchStartTime?: number }>();
        for (const item of a) byId.set(item.MatchID, item);
        for (const item of b) byId.set(item.MatchID, item);
        const merged = [...byId.values()].sort((x, y) => (y.MatchStartTime ?? 0) - (x.MatchStartTime ?? 0));
        return JSON.stringify(key.startsWith('mmrmatches:') ? merged.slice(0, MAX_STORED_MATCHES) : merged);
      }
    }
  } catch {
    // on-device data is corrupted → use the copy from the file
  }
  return value;
}

/** Keys ending in ':' are prefixes (per account); other keys must match exactly. */
const isAllowed = (key: string) => ALLOWED.some((p) => (p.endsWith(':') ? key.startsWith(p) : key === p));

/** Create the backup file and open the share sheet (save to Files / Drive / send to another device). Returns the number of items backed up. */
const BACKUP_FILE_RE = /^valo-shop-tracker-.*\.json$/;

/**
 * Delete exported backup files left in the cache folder (plain JSON with shop / match history).
 * Not deleted right after sharing because the receiving app (e.g. Drive) may still be reading the file;
 * called on the next app start and before a new export instead.
 */
export function cleanupBackupFiles(): void {
  try {
    for (const entry of new Directory(Paths.cache).list()) {
      if (entry instanceof File && BACKUP_FILE_RE.test(entry.name)) entry.delete();
    }
  } catch {
    // ignore (cache folder unavailable)
  }
}

export async function exportBackup(): Promise<number> {
  cleanupBackupFiles();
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

/** Validate, merge, and write allowed keys from a backup payload into MMKV. Returns the number of restored keys. */
export function applyBackupData(data: Record<string, unknown>): number {
  let restored = 0;
  for (const [key, value] of Object.entries(data)) {
    if (!isAllowed(key) || typeof value !== 'string' || !isValidValue(key, value)) continue;
    appStorage.set(key, mergeWithExisting(key, value));
    restored++;
  }
  return restored;
}

/**
 * Pick a backup file and write the data back. Existing data with the same keys is replaced by the file's copy.
 * Returns the number of items restored, or null if the user cancelled picking a file.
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

  const restored = applyBackupData(backup.data);
  // Rehydrate the running stores from the data just written (shop history updates itself via the MMKV listener).
  await Promise.all(Object.values(STORES).map((s) => s.persist.rehydrate()));
  return restored;
}
