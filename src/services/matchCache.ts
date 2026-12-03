import { appStorage, readJSON } from '@/services/storage';

/** Tổng kết tháng xem tối đa 6 tháng → giữ tóm tắt trận ~7 tháng là đủ. */
const MAX_AGE_MS = 214 * 86_400_000;
/** Chặn trên mỗi tài khoản cho mỗi loại cache (phòng người chơi cực nhiều trận). */
const MAX_PER_ACCOUNT = 1000;
const LAST_RUN_KEY = 'matchCache.prunedAt';
const RUN_EVERY_MS = 86_400_000;

/**
 * Dọn cache trận đã lưu (`match:` tóm tắt, `matchdeep:` phân tích sâu): bỏ trận quá cũ, giữ tối đa
 * MAX_PER_ACCOUNT trận mới nhất mỗi tài khoản, xóa định dạng phân tích sâu cũ (v1).
 * Không dọn thì màn Tổng kết / Phân tích chậm dần vì phải đọc hết mọi khóa. Chạy tối đa 1 lần/ngày.
 */
export function pruneMatchCache(now = Date.now()): number {
  const last = Number(appStorage.getString(LAST_RUN_KEY) ?? 0);
  if (now - last < RUN_EVERY_MS) return 0;
  appStorage.set(LAST_RUN_KEY, String(now));

  let removed = 0;
  const drop = (key: string) => {
    appStorage.remove(key);
    removed++;
  };
  const groups = new Map<string, { key: string; t: number }[]>();
  for (const key of appStorage.getAllKeys()) {
    let group: string | null = null;
    if (key.startsWith('matchdeep:v2:')) group = `deep:${key.split(':')[2]}`;
    else if (key.startsWith('matchdeep:')) {
      drop(key); // định dạng cũ, không còn được đọc
      continue;
    } else if (key.startsWith('match:')) group = `match:${key.split(':')[1]}`;
    if (!group) continue;

    const t = readJSON<{ startedAt?: number }>(appStorage, key)?.startedAt;
    if (typeof t !== 'number' || now - t > MAX_AGE_MS) {
      drop(key);
      continue;
    }
    const list = groups.get(group) ?? [];
    list.push({ key, t });
    groups.set(group, list);
  }
  for (const list of groups.values()) {
    if (list.length <= MAX_PER_ACCOUNT) continue;
    list.sort((a, b) => b.t - a.t);
    for (const { key } of list.slice(MAX_PER_ACCOUNT)) drop(key);
  }
  return removed;
}
