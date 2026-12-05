import { appStorage, readJSON, writeJSON } from '@/services/storage';
import type { CompetitiveUpdate } from '@/types/riot';

/**
 * Ranked match RR updates kept on the device for the MMR (Elo) trend. Riot's endpoint only returns the last ~20 matches,
 * so every match seen is accumulated here (across acts) and the trend grows over time.
 */
const key = (puuid: string) => `mmrmatches:${puuid}`;
/** Matches kept per account (newest first). */
export const MAX_STORED_MATCHES = 300;

export function readMmrMatches(puuid: string): CompetitiveUpdate[] {
  const list = readJSON<unknown>(appStorage, key(puuid));
  return Array.isArray(list) ? (list as CompetitiveUpdate[]).filter((m) => typeof m?.MatchID === 'string') : [];
}

/** Adds new matches to the stored list (dedupe by MatchID) and returns the merged list, newest first. */
export function mergeMmrMatches(puuid: string, updates: CompetitiveUpdate[]): CompetitiveUpdate[] {
  const stored = readMmrMatches(puuid);
  const known = new Set(stored.map((m) => m.MatchID));
  const fresh = updates.filter((m) => {
    if (!m?.MatchID || known.has(m.MatchID)) return false;
    known.add(m.MatchID);
    return true;
  });
  if (fresh.length === 0) return stored;
  const merged = [...fresh, ...stored].sort((a, b) => b.MatchStartTime - a.MatchStartTime).slice(0, MAX_STORED_MATCHES);
  writeJSON(appStorage, key(puuid), merged);
  return merged;
}
