import * as SecureStore from 'expo-secure-store';

/** All secrets of a Riot session — stored only in the iOS Keychain, separated per account. */
export interface RiotSession {
  accessToken: string;
  idToken: string;
  entitlementsToken: string;
  ssid: string;
  /** Unix ms when the access_token expires. */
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

/** Per-account Keychain key: riot.<puuid>.<field> (puuid only contains a-z0-9 and "-"). */
const keyFor = (puuid: string, field: Field) => `riot.${puuid}.${FIELD_KEY[field]}`;
/** Old key (single-account version) — only used for data migration. */
const legacyKey = (field: Field) => `riot.${FIELD_KEY[field]}`;

/**
 * AFTER_FIRST_UNLOCK: lets background tasks read the token while the screen is locked.
 * THIS_DEVICE_ONLY: don't sync tokens via iCloud Keychain / backups.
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
 * Counts session clears per account. Keychain reads / writes are async: if the user signs out in the meantime
 * do NOT put the token back into memory (and don't return the token of the account that just signed out).
 */
const clearGen = new Map<string, number>();
const genOf = (puuid: string) => clearGen.get(puuid) ?? 0;

export async function saveSession(puuid: string, session: RiotSession): Promise<void> {
  const gen = genOf(puuid);
  const record = toRecord(session);
  await Promise.all(FIELDS.map((f) => SecureStore.setItemAsync(keyFor(puuid, f), record[f], OPTIONS)));
  if (genOf(puuid) !== gen) {
    // Signed out while writing → delete what was just written.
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
    // Migrate the session from the single-account version to puuid-based keys.
    session = await readFields(legacyKey);
    if (session) {
      await saveSession(puuid, session);
      await Promise.all(FIELDS.map((f) => SecureStore.deleteItemAsync(legacyKey(f), OPTIONS)));
    }
  }
  if (genOf(puuid) !== gen) return null; // signed out while reading
  if (session) memory.set(puuid, session);
  return session;
}

export async function clearSession(puuid: string): Promise<void> {
  clearGen.set(puuid, genOf(puuid) + 1);
  memory.delete(puuid);
  await Promise.all(FIELDS.map((f) => SecureStore.deleteItemAsync(keyFor(puuid, f), OPTIONS)));
}

/** Wipe every known key (including old keys). */
export async function clearAllSessions(puuids: string[]): Promise<void> {
  await Promise.all([
    ...puuids.map(clearSession),
    ...FIELDS.map((f) => SecureStore.deleteItemAsync(legacyKey(f), OPTIONS)),
  ]);
  memory.clear();
}
