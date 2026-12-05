import { appStorage, readJSON } from '@/services/storage';

/** Monthly recap covers up to 6 months → keeping ~7 months of match summaries is enough. */
const MAX_AGE_MS = 214 * 86_400_000;
/** Per-account cap for each cache type (guards against players with huge match counts). */
const MAX_PER_ACCOUNT = 1000;
const LAST_RUN_KEY = 'matchCache.prunedAt';
const RUN_EVERY_MS = 86_400_000;

/**
 * Prune the saved match cache (`match:` summaries, `matchdeep:` deep analysis): drop matches that are too old, keep at most
 * the MAX_PER_ACCOUNT newest matches per account, delete the old deep analysis format (v1).
 * Without pruning, the Recap / Analysis screens get slower since they read every key. Runs at most once a day.
 */
/** Keys parsed per batch before yielding to the JS event loop (keeps scrolling smooth during the prune). */
const BATCH = 100;
const yieldToEventLoop = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function pruneMatchCache(now = Date.now()): Promise<number> {
  const last = Number(appStorage.getString(LAST_RUN_KEY) ?? 0);
  if (now - last < RUN_EVERY_MS) return 0;
  appStorage.set(LAST_RUN_KEY, String(now));

  let removed = 0;
  const drop = (key: string) => {
    appStorage.remove(key);
    removed++;
  };
  const groups = new Map<string, { key: string; t: number }[]>();
  let parsed = 0;
  for (const key of appStorage.getAllKeys()) {
    let group: string | null = null;
    if (key.startsWith('matchdeep:v2:')) group = `deep:${key.split(':')[2]}`;
    else if (key.startsWith('matchdeep:')) {
      drop(key); // old format, no longer read
      continue;
    } else if (key.startsWith('match:')) group = `match:${key.split(':')[1]}`;
    if (!group) continue;

    if (++parsed % BATCH === 0) await yieldToEventLoop();
    if (appStorage.getString(key) === undefined) continue; // removed meanwhile (e.g. logout)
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
