import { getRandomBytes } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createMMKV, deleteMMKV, existsMMKV, type MMKV } from 'react-native-mmkv';
import type { StateStorage } from 'zustand/middleware';

/** Static data cache from valorant-api.com (public, safe to clear at any time) — no encryption needed. */
export const assetStorage = createMMKV({ id: 'valo-asset-cache' });

const APP_STORE_ID = 'valo-app';
/** AES-256 encryption key for appStorage, kept in Keychain/Keystore (not backed up, not synced). */
const APP_KEY_NAME = 'mmkv.valo-app.key';
const KEY_OPTIONS: SecureStore.SecureStoreOptions = {
  // The 7 AM background task must be able to read it while the device is locked (like the session token).
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
/** Small unencrypted store that only remembers "appStorage is encrypted" (holds no user data). */
const metaStorage = createMMKV({ id: 'valo-meta' });
const ENCRYPTED_FLAG = 'appStorageEncrypted';

function newKey(): string {
  // 32 hex chars = 16 secure random bytes (CSPRNG) — the key length MMKV's AES-256 expects.
  return Array.from(getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * User data (Riot ID, PUUID, shop history, wishlist, settings) is AES-256 encrypted on disk.
 * Rooted/jailbroken devices or backups can't read it without the key in the Keychain.
 * - First run (old unencrypted version): encrypt in place, keeping the data.
 * - Key lost (restored to a new device) but the file is encrypted: data can't be decrypted → create a new store.
 */
function openAppStorage(): MMKV {
  if (Platform.OS === 'web') return createMMKV({ id: APP_STORE_ID });
  let key: string | null;
  try {
    key = SecureStore.getItem(APP_KEY_NAME, KEY_OPTIONS);
  } catch {
    // Keychain not ready (device not unlocked since boot): use a temporary store, DON'T touch the real file.
    // The temporary store is wiped on every open and encrypted with a random key that lives only for this run → no
    // plaintext data is left on disk, and the next run can't read it back either.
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

/** User data: wishlist, shop history, settings (AES-256 encrypted). */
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

/** Adapter so zustand/persist saves to MMKV (sync, no UI flicker on app launch). */
export const mmkvStateStorage: StateStorage = {
  getItem: (name) => appStorage.getString(name) ?? null,
  setItem: (name, value) => appStorage.set(name, value),
  removeItem: (name) => {
    appStorage.remove(name);
  },
};
