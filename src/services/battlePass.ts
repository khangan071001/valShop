import type { AssetIndex } from '@/services/assetMapper';
import { getCurrentActUuid } from '@/services/assetMapper';
import type { ContractsResponse } from '@/types/riot';

/** Battle Pass summary for the current Act — shared by the Battle Pass screen and the widget. */
export interface BattlePassSnapshot {
  level: number;
  maxLevel: number;
  /** XP earned in the current level / XP needed to reach the next level. */
  progress: number;
  needed: number;
  /** Total XP still needed to complete the Battle Pass. */
  remainingXp: number;
  /** Unix ms when the Act ends (null if unknown). */
  endsAt: number | null;
  /** XP still obtainable from open, unfinished weekly missions. */
  pendingWeeklyXp: number;
  weeklyDone: number;
  weeklyTotal: number;
}

export function getBattlePassSnapshot(index: AssetIndex, data: ContractsResponse): BattlePassSnapshot | null {
  const actUuid = getCurrentActUuid(undefined, index);
  const def = Object.values(index.contracts).find((c) => c.relationType === 'Season' && c.relationUuid === actUuid);
  if (!def) return null;
  const entry = data.Contracts.find((c) => c.ContractDefinitionID === def.uuid);
  const level = entry?.ProgressionLevelReached ?? 0;
  const progress = entry?.ProgressionTowardsNextLevel ?? 0;
  const maxLevel = def.levelXp.length;
  const remainingXp = Math.max(0, def.levelXp.slice(level).reduce((s, x) => s + x, 0) - progress);

  let pendingWeeklyXp = 0;
  let weeklyDone = 0;
  let weeklyTotal = 0;
  for (const m of data.Missions) {
    const mdef = index.missions[m.ID];
    if (mdef?.type !== 'EAresMissionType::Weekly') continue;
    weeklyTotal += 1;
    if (m.Complete) weeklyDone += 1;
    else pendingWeeklyXp += mdef.xpGrant ?? 0;
  }

  const act = index.seasons.find((s) => s.uuid === actUuid);
  const endsAt = act ? Date.parse(act.endTime) : NaN;
  return {
    level,
    maxLevel,
    progress,
    needed: def.levelXp[level] ?? 0,
    remainingXp,
    endsAt: Number.isFinite(endsAt) ? endsAt : null,
    pendingWeeklyXp,
    weeklyDone,
    weeklyTotal,
  };
}
