import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createMMKV, deleteMMKV, existsMMKV, type MMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

/** Cache dữ liệu tĩnh từ valorant-api.com (công khai, có thể xóa an toàn bất cứ lúc nào) — không cần mã hóa. */
export const assetStorage = createMMKV({ id: 'valo-asset-cache' });

const APP_STORE_ID = 'valo-app';
/** Khóa mã hóa AES-256 của appStorage, nằm trong Keychain/Keystore (không sao lưu, không đồng bộ). */
const APP_KEY_NAME = 'mmkv.valo-app.key';
const KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  // Tác vụ nền 7h sáng cần đọc được khi máy đang khóa màn hình (giống token phiên).
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
/** Store nhỏ không mã hóa, chỉ ghi nhớ "appStorage đã được mã hóa" (không chứa dữ liệu người dùng). */
const metaStorage = createMMKV({ id: 'valo-meta' });
const ENCRYPTED_FLAG = 'appStorageEncrypted';

function newKey(): string {
  // 32 ký tự hex = 16 byte ngẫu nhiên an toàn (CSPRNG) — đủ độ dài khóa AES-256 của MMKV.
  return Array.from(getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Dữ liệu người dùng (Riot ID, PUUID, lịch sử shop, wishlist, cài đặt) được mã hóa AES-256 trên đĩa.
 * Máy đã root/jailbreak hoặc bản sao lưu cũng không đọc được nếu không có khóa trong Keychain.
 * - Lần đầu (bản cũ chưa mã hóa): mã hóa tại chỗ, giữ nguyên dữ liệu.
 * - Khóa mất (khôi phục sang máy mới) mà file đã mã hóa: dữ liệu không giải mã được → tạo store mới.
 */
function openAppStorage(): MMKV {
  if (Platform.OS === 'web') return createMMKV({ id: APP_STORE_ID });
  let key: string | null;
  try {
    key = SecureStore.getItem(APP_KEY_NAME, KEY_OPTIONS);
  } catch {
    // Keychain chưa sẵn sàng (máy chưa mở khóa lần nào sau khi bật): dùng store tạm, KHÔNG đụng file thật.
    // Store tạm được xóa mỗi lần mở và mã hóa bằng khóa ngẫu nhiên chỉ sống trong phiên chạy này → không để lại
    // dữ liệu dạng chữ thường trên đĩa, và lần chạy sau cũng không đọc lại được.
    const volatileId = `${APP_STORE_ID}-volatile`;
    if (existsMMKV(volatileId)) deleteMMKV(volatileId);
    return createMMKV({ id: volatileId, encryptionKey: newKey(), encryptionType: 'AES-256' });
  }
  if (key) return createMMKV({ id: APP_STORE_ID, encryptionKey: key, encryptionType: 'AES-256' });

  key = newKey();
  if (metaStorage.getBoolean(ENCRYPTED_FLAG) && existsMMKV(APP_STORE_ID)) deleteMMKV(APP_STORE_ID);
  SecureStore.setItem(APP_KEY_NAME, key, KEY_OPTIONS);
  const store = createMMKV({ id: APP_STORE_ID });
  store.encrypt(key, 'AES-256');
  metaStorage.set(ENCRYPTED_FLAG, true);
  return store;
}

/** Dữ liệu người dùng: wishlist, lịch sử shop, cài đặt (mã hóa AES-256). */
export const appStorage = openAppStorage();

type Storage = MMKV;

export function readJSON<T>(store: Storage, key: string): T | undefined {
  const raw = store.getString(key);
  if (raw === undefined) return undefined;
  try {
    return JSON.parse(raw) as T;
  } catch {
    store.remove(key);
    return undefined;
  }
}

export function writeJSON(store: Storage, key: string, value: unknown): void {
  store.set(key, JSON.stringify(value));
}

/** Adapter để zustand/persist lưu vào MMKV (đồng bộ, không nháy UI khi mở app). */
export const mmkvStateStorage: StateStorage = {
  getItem: (name) => appStorage.getString(name) ?? null,
  setItem: (name, value) => appStorage.set(name, value),
  removeItem: (name) => {
    appStorage.remove(name);
  },
};
