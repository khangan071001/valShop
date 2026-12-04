import { useQueries, useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { riotEndpoints } from '@/api/riotEndpoints';
import { useProStore } from '@/services/pro';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { useAuthStore } from '@/store/useAuthStore';
import type { CompetitiveUpdate, MatchDetailsResponse, MatchKill } from '@/types/riot';

/**
 * Phân tích sâu (Pro): tấn công/phòng thủ, First Blood/First Death, Clutch, HS% theo súng.
 * Tính từ chi tiết round của Riot rồi chỉ lưu BẢN TÓM TẮT gọn theo trận (chi tiết gốc rất nặng).
 */
export interface WeaponStat {
  kills: number;
  hs: number;
  bs: number;
  ls: number;
}

export interface DeepMatch {
  v: 1;
  matchId: string;
  startedAt: number;
  queueId: string;
  atk: { played: number; won: number };
  def: { played: number; won: number };
  firstBloods: number;
  firstDeaths: number;
  clutchAttempts: number;
  /** Số clutch thắng theo số địch còn lại (1 = 1v1 …). */
  clutchWon: Record<number, number>;
  /** key = UUID súng (chữ thường). Bắn trúng tính theo súng chính mua trong round. */
  weapons: Record<string, WeaponStat>;
}

// v2: cách đếm clutch mới (bỏ người AFK / mất kết nối, tính hồi sinh) → không dùng lại kết quả cũ.
const deepKey = (puuid: string, matchId: string) => `matchdeep:v2:${puuid}:${matchId}`;

export function computeDeepMatch(details: MatchDetailsResponse, puuid: string): DeepMatch | null {
  const players = details.players ?? [];
  const me = players.find((p) => p.subject === puuid);
  if (!me || !details.matchInfo) return null;
  const teamOf = new Map(players.map((p) => [p.subject, p.teamId]));
  const out: DeepMatch = {
    v: 1,
    matchId: details.matchInfo.matchId,
    startedAt: details.matchInfo.gameStartMillis,
    queueId: details.matchInfo.queueID,
    atk: { played: 0, won: 0 },
    def: { played: 0, won: 0 },
    firstBloods: 0,
    firstDeaths: 0,
    clutchAttempts: 0,
    clutchWon: {},
    weapons: {},
  };
  const weapon = (id: string) => {
    const k = id.toLowerCase();
    return (out.weapons[k] ??= { kills: 0, hs: 0, bs: 0, ls: 0 });
  };

  for (const r of details.roundResults ?? []) {
    const stats = r.playerStats ?? [];
    const won = r.winningTeam === me.teamId;

    // Phe của mình trong round = phe đội thắng nếu mình thắng, ngược lại là phe còn lại.
    const winRole = r.winningTeamRole;
    if (winRole === 'Attacker' || winRole === 'Defender') {
      const myRole = won ? winRole : winRole === 'Attacker' ? 'Defender' : 'Attacker';
      const side = myRole === 'Attacker' ? out.atk : out.def;
      side.played++;
      if (won) side.won++;
    }

    const kills: MatchKill[] = stats.flatMap((p) => p.kills ?? []).sort((a, b) => a.roundTime - b.roundTime);
    if (r.firstBloodPlayer ? r.firstBloodPlayer === puuid : kills[0]?.killer === puuid) out.firstBloods++;
    if (kills[0]?.victim === puuid) out.firstDeaths++;

    // Clutch: lúc đồng đội đã chết hết, mình còn sống, địch còn ≥ 1 → tính một lần thử clutch 1vN.
    // Chỉ tính người thật sự có mặt trong round: bỏ người AFK / đã thoát (không có trong playerStats của round).
    const present = stats.filter((p) => !p.wasAfk).map((p) => p.subject);
    const alive = new Set(present.length > 0 ? present : players.map((p) => p.subject));
    let clutchSize = 0;
    const diedAt = new Map<string, number>();
    for (const k of kills) {
      // Người đã chết mà vẫn hạ được địch BẰNG SÚNG, SAU lúc chết → đã được hồi sinh (Sage / Clove).
      // Không tính hạ gục bằng chiêu (molly, lựu đạn…) vì chiêu vẫn gây sát thương sau khi chủ nhân đã chết.
      const death = diedAt.get(k.killer);
      if (
        death !== undefined &&
        !alive.has(k.killer) &&
        // Súng / dao (không phải chiêu hay bom — những thứ vẫn gây sát thương sau khi chủ nhân đã chết).
        k.finishingDamage?.damageType !== 'Ability' &&
        k.finishingDamage?.damageType !== 'Bomb' &&
        k.finishingDamage?.damageType !== undefined &&
        k.roundTime > death
      ) {
        alive.add(k.killer);
      }
      alive.delete(k.victim);
      diedAt.set(k.victim, k.roundTime);
      if (clutchSize || !alive.has(puuid)) continue;
      let allies = 0;
      let enemies = 0;
      for (const s of alive) {
        if (teamOf.get(s) === me.teamId) allies++;
        else enemies++;
      }
      if (allies === 1 && enemies > 0) clutchSize = enemies;
    }
    if (clutchSize) {
      out.clutchAttempts++;
      if (won) out.clutchWon[clutchSize] = (out.clutchWon[clutchSize] ?? 0) + 1;
    }

    const mine = stats.find((p) => p.subject === puuid);
    if (!mine) continue;
    for (const k of mine.kills ?? []) {
      if (k.finishingDamage?.damageType === 'Weapon' && k.finishingDamage.damageItem) weapon(k.finishingDamage.damageItem).kills++;
    }
    const gun = mine.economy?.weapon;
    if (gun) {
      const w = weapon(gun);
      for (const d of mine.damage ?? []) {
        w.hs += d.headshots;
        w.bs += d.bodyshots;
        w.ls += d.legshots;
      }
    }
  }
  return out;
}

async function getDeepMatch(puuid: string, matchId: string): Promise<DeepMatch | null> {
  const cached = readJSON<DeepMatch>(appStorage, deepKey(puuid, matchId));
  if (cached?.v === 1) return cached;
  const details = await riotEndpoints.getMatchDetails(matchId, puuid);
  const deep = computeDeepMatch(details, puuid);
  if (deep) writeJSON(appStorage, deepKey(puuid, matchId), deep);
  return deep;
}

/** Tóm tắt sâu cho các trận (theo danh sách ID của Lịch sử đấu). Chỉ chạy khi là Pro. */
export function useDeepMatches(matchIds: string[]) {
  const puuid = useAuthStore((s) => s.puuid);
  const isPro = useProStore((s) => s.isPro);
  const results = useQueries({
    queries: matchIds.map((id) => ({
      queryKey: ['riot', 'matchDeep', puuid, id] as const,
      queryFn: () => getDeepMatch(puuid!, id),
      enabled: !!puuid && isPro,
      staleTime: Infinity,
    })),
  });
  const data = results.map((r) => r.data).filter((d): d is DeepMatch => !!d);
  return { matches: data, loading: results.some((r) => r.isPending && r.fetchStatus !== 'idle') };
}

export function aggregateDeep(list: DeepMatch[]) {
  const atk = { played: 0, won: 0 };
  const def = { played: 0, won: 0 };
  let fb = 0;
  let fd = 0;
  let clutchAttempts = 0;
  const clutchWon: Record<number, number> = {};
  const weapons = new Map<string, WeaponStat>();
  for (const m of list) {
    atk.played += m.atk.played;
    atk.won += m.atk.won;
    def.played += m.def.played;
    def.won += m.def.won;
    fb += m.firstBloods;
    fd += m.firstDeaths;
    clutchAttempts += m.clutchAttempts;
    for (const [n, c] of Object.entries(m.clutchWon)) clutchWon[Number(n)] = (clutchWon[Number(n)] ?? 0) + c;
    for (const [id, w] of Object.entries(m.weapons)) {
      const cur = weapons.get(id) ?? { kills: 0, hs: 0, bs: 0, ls: 0 };
      cur.kills += w.kills;
      cur.hs += w.hs;
      cur.bs += w.bs;
      cur.ls += w.ls;
      weapons.set(id, cur);
    }
  }
  const clutchTotalWon = Object.values(clutchWon).reduce((s, c) => s + c, 0);
  return { atk, def, fb, fd, clutchAttempts, clutchWon, clutchTotalWon, weapons };
}

// ---------- RR cả mùa ----------

const seasonKey = (puuid: string) => `rrseason:${puuid}`;
const PAGE = 20;
const MAX_PAGES = 8;

/**
 * Lịch sử RR dài hạn: tải lùi từng trang 20 trận tới khi gặp trận đã lưu, hết mùa hiện tại
 * hoặc đủ 8 trang (160 trận). Lưu bền theo tài khoản nên lần sau chỉ tải phần mới.
 */
async function syncSeasonRR(puuid: string, seasonId: string): Promise<CompetitiveUpdate[]> {
  const stored = readJSON<CompetitiveUpdate[]>(appStorage, seasonKey(puuid)) ?? [];
  const known = new Set(stored.map((m) => m.MatchID));
  const fresh: CompetitiveUpdate[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await riotEndpoints.getCompetitiveUpdatesPage(page * PAGE, page * PAGE + PAGE, puuid);
    const matches = res.Matches ?? [];
    let stop = matches.length < PAGE;
    for (const m of matches) {
      if (known.has(m.MatchID) || m.SeasonID !== seasonId) {
        stop = true;
        continue;
      }
      fresh.push(m);
    }
    if (stop) break;
  }
  const merged = [...fresh, ...stored.filter((m) => m.SeasonID === seasonId)]
    .sort((a, b) => b.MatchStartTime - a.MatchStartTime)
    .slice(0, 400);
  writeJSON(appStorage, seasonKey(puuid), merged);
  return merged;
}

export function useSeasonRR(seasonId: string | undefined) {
  const puuid = useAuthStore((s) => s.puuid);
  const isPro = useProStore((s) => s.isPro);
  const query = useQuery({
    queryKey: ['riot', 'rrSeason', puuid, seasonId],
    queryFn: () => syncSeasonRR(puuid!, seasonId!),
    initialData: () => {
      const stored = puuid ? readJSON<CompetitiveUpdate[]>(appStorage, seasonKey(puuid)) : undefined;
      return stored?.filter((m) => m.SeasonID === seasonId);
    },
    initialDataUpdatedAt: 0,
    enabled: !!puuid && !!seasonId && isPro,
    staleTime: 10 * 60 * 1000,
  });
  const summary = useMemo(() => {
    const list = [...(query.data ?? [])].sort((a, b) => a.MatchStartTime - b.MatchStartTime);
    if (list.length === 0) return null;
    let net = 0;
    let wins = 0;
    let losses = 0;
    let peak = list[0]!;
    // Đường RR tích lũy để vẽ: mỗi điểm = tổng RR từ đầu mùa tới trận đó.
    const points: number[] = [];
    for (const m of list) {
      if (!m.IsPlacementMatch) {
        net += m.RankedRatingEarned;
        if (m.RankedRatingEarned > 0) wins++;
        else if (m.RankedRatingEarned < 0) losses++;
      }
      points.push(net);
      const better =
        m.TierAfterUpdate > peak.TierAfterUpdate ||
        (m.TierAfterUpdate === peak.TierAfterUpdate && m.RankedRatingAfterUpdate > peak.RankedRatingAfterUpdate);
      if (better) peak = m;
    }
    return { count: list.length, net, wins, losses, peak, points };
  }, [query.data]);
  return { ...query, summary };
}
