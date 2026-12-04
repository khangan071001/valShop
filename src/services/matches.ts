import { useQueries, useQuery } from '@tanstack/react-query';

import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { persistedInitial, writeQueryCache } from '@/services/queryCache';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { useAuthStore } from '@/store/useAuthStore';
import type { MatchDetailsResponse, MatchHistoryResponse } from '@/types/riot';

/** Bản tóm tắt nhẹ của một trận (chi tiết gốc của Riot rất nặng nên không lưu). */
export interface MatchSummary {
  matchId: string;
  startedAt: number;
  durationMs: number | null;
  queueId: string;
  mapUrl: string;
  agentId: string;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  rounds: number;
  /** null = không có thắng/thua theo đội (Đấu Tử Chiến). */
  result: 'win' | 'loss' | 'draw' | null;
  teamRounds: number | null;
  enemyRounds: number | null;
  /** Hạng trong trận theo điểm chiến đấu (1 = MVP). */
  placement: number;
  playerCount: number;
}

export const QUEUE_LABEL: Record<string, string> = {
  competitive: 'Cạnh tranh',
  unrated: 'Thường',
  swiftplay: 'Siêu Tốc',
  spikerush: 'Spike Rush',
  deathmatch: 'Đấu Tử Chiến',
  hurm: 'Đấu Đội',
  ggteam: 'Leo Thang',
  premier: 'Premier',
  newmap: 'Bản đồ mới',
  onefa: 'Nhân Bản',
  snowball: 'Ném Tuyết',
  '': 'Tùy chỉnh',
};

const summaryKey = (puuid: string, matchId: string) => `match:${puuid}:${matchId}`;

export function summarizeMatch(details: MatchDetailsResponse, puuid: string): MatchSummary | null {
  // Riot đôi khi trả dữ liệu trận thiếu (trận bị hủy, đang xử lý) → không crash.
  const players = details.players ?? [];
  const me = players.find((p) => p.subject === puuid);
  if (!me || !details.matchInfo) return null;
  const myTeam = details.teams?.find((t) => t.teamId === me.teamId);
  const enemy = details.teams?.find((t) => t.teamId !== me.teamId);
  const isTeamGame = !!myTeam && !!enemy && details.teams!.length === 2;

  let result: MatchSummary['result'] = null;
  if (isTeamGame) {
    // Xét cờ thắng của Riot trước: trận đầu hàng có thể kết thúc khi tỉ số đang hòa.
    result = myTeam.won ? 'win' : enemy.won ? 'loss' : 'draw';
  }

  const ranked = [...players].sort((a, b) => (b.stats?.score ?? 0) - (a.stats?.score ?? 0));

  return {
    matchId: details.matchInfo.matchId,
    startedAt: details.matchInfo.gameStartMillis,
    durationMs: details.matchInfo.gameLengthMillis,
    queueId: details.matchInfo.queueID,
    mapUrl: details.matchInfo.mapId,
    agentId: me.characterId,
    kills: me.stats?.kills ?? 0,
    deaths: me.stats?.deaths ?? 0,
    assists: me.stats?.assists ?? 0,
    score: me.stats?.score ?? 0,
    rounds: me.stats?.roundsPlayed ?? 0,
    result,
    teamRounds: isTeamGame ? myTeam.roundsWon : null,
    enemyRounds: isTeamGame ? enemy.roundsWon : null,
    placement: ranked.findIndex((p) => p.subject === puuid) + 1,
    playerCount: players.length,
  };
}

/** Lấy tóm tắt trận: dùng cache MMKV nếu có (trận đã kết thúc không đổi), nếu không thì gọi API. */
async function getMatchSummary(puuid: string, matchId: string): Promise<MatchSummary | null> {
  const cached = readJSON<MatchSummary>(appStorage, summaryKey(puuid, matchId));
  if (cached) return cached;
  const details = await riotEndpoints.getMatchDetails(matchId, puuid);
  const summary = summarizeMatch(details, puuid);
  if (summary) writeJSON(appStorage, summaryKey(puuid, matchId), summary);
  return summary;
}

/** Danh sách trận gần đây + chi tiết từng trận (tải song song, giới hạn số trận để tránh rate-limit). */
export function useRecentMatches(limit = 15) {
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const enabled = useAuthStore((s) => s.isAuthenticated) && !!puuid;

  const history = useQuery({
    queryKey: riotQueryKeys.matches(puuid, shard),
    queryFn: async () => {
      const data = await riotEndpoints.getMatchHistory(limit, puuid);
      writeQueryCache('matches', puuid, shard, data);
      return data;
    },
    // Danh sách trận lần trước hiện ngay; tóm tắt từng trận đã có sẵn trong MMKV.
    ...persistedInitial<MatchHistoryResponse>('matches', puuid, shard),
    enabled,
    staleTime: 2 * 60 * 1000,
  });

  const ids = (history.data?.History ?? []).slice(0, limit).map((h) => h.MatchID);
  const details = useQueries({
    queries: ids.map((id) => ({
      queryKey: ['riot', 'match', puuid, id] as const,
      queryFn: () => getMatchSummary(puuid!, id),
      enabled,
      staleTime: Infinity,
    })),
  });

  return {
    history,
    matches: details.map((d) => d.data).filter((m): m is MatchSummary => !!m),
    loadingDetails: details.some((d) => d.isPending),
  };
}
