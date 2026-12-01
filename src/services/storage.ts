import { createMMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

/** Cache dữ liệu tĩnh từ valorant-api.com (có thể xóa an toàn bất cứ lúc nào). */
export const assetStorage = createMMKV({ id: 'valo-asset-cache' });

/** Dữ liệu người dùng: wishlist, lịch sử shop, cài đặt. */
export const appStorage = createMMKV({ id: 'valo-app' });

type Storage = typeof assetStorage;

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
