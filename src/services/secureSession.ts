import * as SecureStore from 'expo-secure-store';

/** Toàn bộ bí mật của một phiên Riot — chỉ lưu trong iOS Keychain, tách riêng theo tài khoản. */
export interface RiotSession {
  accessToken: string;
  idToken: string;
  entitlementsToken: string;
  ssid: string;
  /** Unix ms khi access_token hết hạn. */
  expiresAt: number;
}

const FIELDS = ['accessToken', 'idToken', 'entitlementsToken', 'ssid', 'expiresAt'] as const;
type Field = (typeof FIELDS)[number];

const FIELD_KEY: Record<Field, string> = {
  accessToken: 'access_token',
  idToken: 'id_token',
  entitlementsToken: 'entitlements_token',
  ssid: 'ssid',
  expiresAt: 'expires_at',
};

/** Khóa Keychain theo tài khoản: riot.<puuid>.<field> (puuid chỉ chứa a-z0-9 và "-"). */
const keyFor = (puuid: string, field: Field) => `riot.${puuid}.${FIELD_KEY[field]}`;
/** Khóa cũ (bản 1 tài khoản) — chỉ dùng để chuyển dữ liệu. */
const legacyKey = (field: Field) => `riot.${FIELD_KEY[field]}`;

/**
 * AFTER_FIRST_UNLOCK: cho phép tác vụ nền đọc token khi máy đang khóa màn hình.
 * THIS_DEVICE_ONLY: không đồng bộ token qua iCloud Keychain / bản sao lưu.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};

const memory = new Map<string, RiotSession>();

function toRecord(session: RiotSession): Record<Field, string> {
  return {
    accessToken: session.accessToken,
    idToken: session.idToken,
    entitlementsToken: session.entitlementsToken,
    ssid: session.ssid,
    expiresAt: String(session.expiresAt),
  };
}

async function readFields(getKey: (f: Field) => string): Promise<RiotSession | null> {
  const values = await Promise.all(FIELDS.map((f) => SecureStore.getItemAsync(getKey(f), OPTIONS)));
  const [accessToken, idToken, entitlementsToken, ssid, expiresAt] = values;
  if (!accessToken || !idToken || !entitlementsToken || !ssid) return null;
  return { accessToken, idToken, entitlementsToken, ssid, expiresAt: Number(expiresAt) || 0 };
}

/**
 * Đếm số lần xóa phiên của mỗi tài khoản. Đọc / ghi Keychain là bất đồng bộ: nếu người dùng đăng xuất trong lúc đó
 * thì KHÔNG đưa token trở lại bộ nhớ (và không trả về token của tài khoản vừa đăng xuất).
 */
const clearGen = new Map<string, number>();
const genOf = (puuid: string) => clearGen.get(puuid) ?? 0;

export async function saveSession(puuid: string, session: RiotSession): Promise<void> {
  const gen = genOf(puuid);
  const record = toRecord(session);
  await Promise.all(FIELDS.map((f) => SecureStore.setItemAsync(keyFor(puuid, f), record[f], OPTIONS)));
  if (genOf(puuid) !== gen) {
    // Đã đăng xuất trong lúc ghi → xóa lại phần vừa ghi.
    await Promise.all(FIELDS.map((f) => SecureStore.deleteItemAsync(keyFor(puuid, f), OPTIONS))).catch(() => undefined);
    return;
  }
  memory.set(puuid, session);
}

export async function loadSession(puuid: string): Promise<RiotSession | null> {
  const cached = memory.get(puuid);
  if (cached) return cached;
  const gen = genOf(puuid);

  let session = await readFields((f) => keyFor(puuid, f));
  if (!session) {
    // Chuyển phiên từ phiên bản 1 tài khoản sang khóa theo puuid.
    session = await readFields(legacyKey);
    if (session) {
      await saveSession(puuid, session);
      await Promise.all(FIELDS.map((f) => SecureStore.deleteItemAsync(legacyKey(f), OPTIONS)));
    }
  }
  if (genOf(puuid) !== gen) return null; // đã đăng xuất trong lúc đọc
  if (session) memory.set(puuid, session);
  return session;
}

export async function clearSession(puuid: string): Promise<void> {
  clearGen.set(puuid, genOf(puuid) + 1);
  memory.delete(puuid);
  await Promise.all(FIELDS.map((f) => SecureStore.deleteItemAsync(keyFor(puuid, f), OPTIONS)));
}

/** Xóa sạch mọi khóa đã biết (gồm cả khóa cũ). */
export async function clearAllSessions(puuids: string[]): Promise<void> {
  await Promise.all([
    ...puuids.map(clearSession),
    ...FIELDS.map((f) => SecureStore.deleteItemAsync(legacyKey(f), OPTIONS)),
  ]);
  memory.clear();
}
