import type { CompetitiveUpdate } from '@/types/riot';

/**
 * MMR estimate from RR gains/losses.
 *
 * Riot never exposes the hidden MMR (not in game, not in any API). The usual community heuristic: if your MMR is
 * above your rank you gain more RR per win than you lose per loss (e.g. +25 / -15), and the other way round when
 * it is below. This turns the recent average win/loss RR into an approximate rank. It is an ESTIMATE only.
 */

/** Matches used for the estimate (most recent first). */
export const MAX_MATCHES = 30;
/** Minimum wins AND losses before showing an estimate. */
export const MIN_EACH = 3;
/** Average win RR minus average loss RR that corresponds to roughly one full tier between MMR and rank. */
const RR_DIFF_PER_TIER = 16;
/** First and last rated tiers (Iron 1 … Radiant). */
const MIN_TIER = 3;
const MAX_TIER = 27;

export type MmrVerdict = 'higher' | 'same' | 'lower';
export type MmrConfidence = 'low' | 'medium' | 'high';

export interface MmrEstimate {
  wins: number;
  losses: number;
  avgWin: number;
  avgLoss: number;
  /** Current rank: tier + RR (0–100). */
  tier: number;
  rr: number;
  /** Estimated MMR as a rank (tier) and its offset from the current rank, in tiers (rounded to 0.5). */
  estimatedTier: number;
  offsetTiers: number;
  /** Continuous positions on the tier scale (tier + RR/100) — for charts. */
  position: number;
  rankPosition: number;
  verdict: MmrVerdict;
  confidence: MmrConfidence;
}

/**
 * @param updates competitive updates in any order (duplicates by MatchID are ignored).
 * @returns null when there aren't enough rated wins and losses in the current act.
 */
export function estimateMmr(updates: CompetitiveUpdate[]): MmrEstimate | null {
  const seen = new Set<string>();
  const sorted = [...updates]
    .filter((m) => {
      if (seen.has(m.MatchID)) return false;
      seen.add(m.MatchID);
      return true;
    })
    .sort((a, b) => b.MatchStartTime - a.MatchStartTime);
  const latest = sorted[0];
  if (!latest || latest.TierAfterUpdate < MIN_TIER) return null;

  // Only the current act, rated matches with an actual RR change (no placements, no 0 RR draws / remakes).
  const rated = sorted
    .filter((m) => m.SeasonID === latest.SeasonID && !m.IsPlacementMatch && m.TierAfterUpdate >= MIN_TIER && m.RankedRatingEarned !== 0)
    .slice(0, MAX_MATCHES);
  const wins = rated.filter((m) => m.RankedRatingEarned > 0).map((m) => m.RankedRatingEarned);
  const losses = rated.filter((m) => m.RankedRatingEarned < 0).map((m) => -m.RankedRatingEarned);
  if (wins.length < MIN_EACH || losses.length < MIN_EACH) return null;

  const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const avgWin = avg(wins);
  const avgLoss = avg(losses);
  const diff = avgWin - avgLoss;

  const offsetTiers = Math.max(-3, Math.min(3, Math.round((diff / RR_DIFF_PER_TIER) * 2) / 2));
  const tier = latest.TierAfterUpdate;
  const rr = latest.RankedRatingAfterUpdate;
  // Immortal+ RR has no 100 cap: keep the position inside the current tier.
  const rankPosition = tier + Math.min(Math.max(rr, 0), 99) / 100;
  const position = Math.max(MIN_TIER, Math.min(MAX_TIER + 0.99, rankPosition + offsetTiers));
  const estimatedTier = Math.max(MIN_TIER, Math.min(MAX_TIER, Math.floor(position)));

  const verdict: MmrVerdict = diff >= 6 ? 'higher' : diff <= -6 ? 'lower' : 'same';
  const n = rated.length;
  const confidence: MmrConfidence = n >= 15 ? 'high' : n >= 8 ? 'medium' : 'low';
  return {
    wins: wins.length,
    losses: losses.length,
    avgWin,
    avgLoss,
    tier,
    rr,
    estimatedTier,
    offsetTiers,
    position,
    rankPosition,
    verdict,
    confidence,
  };
}

export interface MmrPoint {
  matchId: string;
  time: number;
  /** Actual rank and estimated MMR on the tier scale (tier + RR/100). */
  rank: number;
  mmr: number;
}

/** Matches looked at per point: enough to find MAX_MATCHES rated ones in the same act. */
const TREND_WINDOW = MAX_MATCHES * 2;

/**
 * MMR estimate over time: one point per match (old → new), each computed only from the matches up to that one.
 * Matches without an estimate yet (not enough wins / losses in that act) are skipped.
 */
export function mmrTrend(updates: CompetitiveUpdate[], maxPoints = 40): MmrPoint[] {
  const seen = new Set<string>();
  const asc = updates
    .filter((m) => {
      if (seen.has(m.MatchID)) return false;
      seen.add(m.MatchID);
      return true;
    })
    .sort((a, b) => a.MatchStartTime - b.MatchStartTime);
  const points: MmrPoint[] = [];
  for (let i = Math.max(0, asc.length - maxPoints); i < asc.length; i++) {
    const m = asc[i]!;
    if (m.IsPlacementMatch) continue;
    const est = estimateMmr(asc.slice(Math.max(0, i + 1 - TREND_WINDOW), i + 1));
    if (est) points.push({ matchId: m.MatchID, time: m.MatchStartTime, rank: est.rankPosition, mmr: est.position });
  }
  return points;
}
