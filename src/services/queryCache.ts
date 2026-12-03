import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { getAuthSnapshot } from '@/store/useAuthStore';

/**
 * Cache bền (MMKV, đã mã hóa) cho dữ liệu Riot để mở app là thấy ngay dữ liệu lần trước,
 * React Query tự tải bản mới ở nền khi dữ liệu đã cũ (stale-while-revalidate).
 * Khóa chứa PUUID → tự bị xóa khi đăng xuất (purgeAccountData xóa mọi khóa chứa PUUID).
 */
interface Entry<T> {
  /** Thời điểm tải (ms) — dùng làm dataUpdatedAt để đồng hồ đếm ngược và staleTime tính đúng. */
  t: number;
  data: T;
}

const key = (kind: string, puuid: string, shard: string) => `qcache:${kind}:${puuid}:${shard}`;

/** Bản đã đọc trong phiên chạy này (tránh parse JSON lại mỗi lần render). */
const memo = new Map<string, Entry<unknown> | null>();

export function readQueryCache<T>(kind: string, puuid: string | null, shard: string): Entry<T> | undefined {
  if (!puuid) return undefined;
  const k = key(kind, puuid, shard);
  if (!memo.has(k)) memo.set(k, readJSON<Entry<unknown>>(appStorage, k) ?? null);
  return (memo.get(k) ?? undefined) as Entry<T> | undefined;
}

/** Xóa bản đã đọc trong bộ nhớ của một tài khoản (gọi khi xóa dữ liệu tài khoản lúc đăng xuất). */
export function clearQueryMemo(puuid: string): void {
  for (const k of memo.keys()) if (k.includes(puuid)) memo.delete(k);
}

export function writeQueryCache<T>(kind: string, puuid: string | null, shard: string, data: T): void {
  // Request trả về SAU khi tài khoản đã đăng xuất → không ghi lại dữ liệu vừa bị xóa.
  if (!puuid || !getAuthSnapshot().accounts[puuid]) return;
  const k = key(kind, puuid, shard);
  const entry: Entry<T> = { t: Date.now(), data };
  memo.set(k, entry);
  writeJSON(appStorage, k, entry);
}

/** Tùy chọn initialData cho useQuery từ cache bền. `usable` loại bỏ bản đã hết hiệu lực. */
export function persistedInitial<T>(
  kind: string,
  puuid: string | null,
  shard: string,
  usable?: (entry: Entry<T>) => boolean,
) {
  const pick = () => {
    const entry = readQueryCache<T>(kind, puuid, shard);
    return entry && (!usable || usable(entry)) ? entry : undefined;
  };
  return {
    initialData: () => pick()?.data,
    initialDataUpdatedAt: () => pick()?.t,
  };
}
