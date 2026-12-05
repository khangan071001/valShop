import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { riotEndpoints } from '@/api/riotEndpoints';
import { LoginGate } from '@/components/LoginGate';
import { ProUpsell } from '@/components/ProUpsell';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/StateView';
import { StatTile } from '@/components/ui/StatTile';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { QUEUE_LABEL } from '@/services/matches';
import { useProStore } from '@/services/pro';
import { useAuthStore } from '@/store/useAuthStore';
import type { MatchDetailsResponse } from '@/types/riot';

/** Round win type symbols: elimination, detonate, defuse, time out. */
const ROUND_CODE: Record<string, string> = { Elimination: '✕', Detonate: '✹', Defuse: '◆', '': '⏱' };

interface PlayerRow {
  subject: string;
  name: string;
  tag: string;
  teamId: string;
  agentIcon: string | null;
  agentName: string;
  rankIcon: string | null;
  kills: number;
  deaths: number;
  assists: number;
  acs: number;
  adr: number;
  hs: number | null;
  isMe: boolean;
}

function buildView(details: MatchDetailsResponse, puuid: string, index: AssetIndex | undefined) {
  const rounds = details.roundResults ?? [];
  const roundCount = Math.max(1, rounds.length);

  // Damage dealt and head/body/leg hits for each player, summed over all rounds.
  const dmg = new Map<string, { damage: number; head: number; body: number; leg: number }>();
  for (const r of rounds) {
    for (const ps of r.playerStats ?? []) {
      const acc = dmg.get(ps.subject) ?? { damage: 0, head: 0, body: 0, leg: 0 };
      for (const d of ps.damage ?? []) {
        acc.damage += d.damage;
        acc.head += d.headshots;
        acc.body += d.bodyshots;
        acc.leg += d.legshots;
      }
      dmg.set(ps.subject, acc);
    }
  }

  const allPlayers = details.players ?? [];
  const me = allPlayers.find((p) => p.subject === puuid);
  const players: PlayerRow[] = allPlayers
    .filter((p) => p.stats)
    .map((p) => {
      const d = dmg.get(p.subject);
      const shots = d ? d.head + d.body + d.leg : 0;
      const played = p.stats!.roundsPlayed || roundCount;
      const agent = index?.agents[p.characterId.toLowerCase()] ?? index?.agents[p.characterId];
      return {
        subject: p.subject,
        name: p.gameName,
        tag: p.tagLine,
        teamId: p.teamId,
        agentIcon: agent?.displayIconSmall ?? null,
        agentName: agent?.displayName ?? '',
        rankIcon: p.competitiveTier > 2 ? (index?.rankTiers[p.competitiveTier]?.smallIcon ?? null) : null,
        kills: p.stats!.kills,
        deaths: p.stats!.deaths,
        assists: p.stats!.assists,
        acs: Math.round(p.stats!.score / played),
        adr: d ? Math.round(d.damage / played) : 0,
        hs: shots > 0 ? Math.round((d!.head / shots) * 100) : null,
        isMe: p.subject === puuid,
      };
    })
    .sort((a, b) => b.acs - a.acs);

  const teams = details.teams ?? [];
  const isTeamGame = teams.length === 2 && !!me;
  const myTeam = isTeamGame ? teams.find((t) => t.teamId === me!.teamId) : undefined;
  const enemyTeam = isTeamGame ? teams.find((t) => t.teamId !== me!.teamId) : undefined;
  // Check the win flag first: a surrendered match can end while the score is tied.
  const result = !myTeam || !enemyTeam ? null : myTeam.won ? 'win' : enemyTeam.won ? 'loss' : 'draw';

  return {
    map: index?.mapsByUrl[details.matchInfo.mapId],
    queue: details.matchInfo.queueID,
    startedAt: details.matchInfo.gameStartMillis,
    durationMin: details.matchInfo.gameLengthMillis ? Math.round(details.matchInfo.gameLengthMillis / 60_000) : null,
    myTeam,
    enemyTeam,
    result,
    me: players.find((p) => p.isMe),
    groups: isTeamGame
      ? [
          { key: 'mine', players: players.filter((p) => p.teamId === myTeam!.teamId), won: result === 'win' },
          { key: 'enemy', players: players.filter((p) => p.teamId === enemyTeam!.teamId), won: result === 'loss' },
        ]
      : [{ key: 'all', players, won: false }],
    rounds: rounds.map((r) => ({
      num: r.roundNum + 1,
      won: myTeam ? r.winningTeam === myTeam.teamId : null,
      code: ROUND_CODE[r.roundResultCode] ?? '•',
    })),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function MatchDetailContent() {
  const t = useT();
  const locale = useLocale();
  const { id } = useLocalSearchParams<{ id: string }>();
  const puuid = useAuthStore((s) => s.puuid);
  const { data: index } = useAssetIndex();

  // Finished matches never change → don't refetch; raw data is very heavy so only keep it in RAM for a few minutes.
  const query = useQuery({
    queryKey: ['riot', 'matchDetails', puuid, id],
    queryFn: () => riotEndpoints.getMatchDetails(id, puuid, true),
    // Only accept UUID match IDs (odd / tampered links aren't spliced into the API path).
    enabled: !!puuid && typeof id === 'string' && UUID_RE.test(id),
    staleTime: Infinity,
    gcTime: 5 * 60 * 1000,
  });

  const view = useMemo(
    () => (query.data && puuid ? buildView(query.data, puuid, index) : null),
    [query.data, puuid, index],
  );

  // Invalid match ID (odd / tampered link): load nothing → report immediately, don't show the loading skeleton forever.
  if (typeof id !== 'string' || !UUID_RE.test(id)) {
    return (
      <View style={styles.center}>
        <ErrorState message={t('Không tìm thấy trận đấu.')} />
      </View>
    );
  }
  if (query.isPending) {
    return (
      <View style={styles.content}>
        <Skeleton height={150} />
        <Skeleton height={80} />
        <Skeleton height={360} />
      </View>
    );
  }
  if (query.isError || !view) {
    return (
      <View style={styles.center}>
        <ErrorState message={describeRiotError(query.error)} onRetry={() => query.refetch()} />
      </View>
    );
  }

  const resultColor = view.result === 'win' ? Colors.win : view.result === 'loss' ? Colors.loss : Colors.draw;
  const resultLabel = view.result === 'win' ? t('THẮNG') : view.result === 'loss' ? t('THUA') : view.result ? t('HÒA') : '';
  const me = view.me;
  const kd = me ? (me.deaths ? me.kills / me.deaths : me.kills) : 0;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={[styles.hero, { borderLeftColor: resultColor }]}>
        {view.map?.listViewIcon ? (
          <Image source={view.map.listViewIcon} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
        ) : null}
        <View style={styles.heroShade} />
        <View style={styles.heroContent}>
          <View style={styles.heroText}>
            <Text style={styles.mapName}>{view.map?.displayName ?? t('Bản đồ')}</Text>
            <Text style={styles.heroMeta}>
              {t(QUEUE_LABEL[view.queue] ?? view.queue)} · {new Date(view.startedAt).toLocaleString(locale)}
              {view.durationMin ? ` · ${view.durationMin}′` : ''}
            </Text>
          </View>
          {view.myTeam && view.enemyTeam ? (
            <View style={styles.scoreBox}>
              <Text style={[styles.score, { color: resultColor }]}>
                {view.myTeam.roundsWon}–{view.enemyTeam.roundsWon}
              </Text>
              <Text style={[styles.resultLabel, { color: resultColor }]}>{resultLabel}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {me && (
        <View style={styles.tiles}>
          <StatTile label="ACS" value={String(me.acs)} />
          <StatTile label="K/D" value={kd.toFixed(2)} color={kd >= 1.2 ? Colors.win : kd < 0.8 ? Colors.loss : undefined} />
          <StatTile label="HS%" value={me.hs === null ? '—' : `${me.hs}%`} />
          <StatTile label="ADR" value={String(me.adr)} />
        </View>
      )}

      {view.rounds.length > 0 && view.myTeam && (
        <View style={styles.card}>
          <SectionHeader label={t('DIỄN BIẾN ROUND')} />
          <View style={styles.rounds}>
            {view.rounds.map((r) => (
              <View
                key={r.num}
                style={[styles.round, { backgroundColor: r.won ? Colors.win + '33' : Colors.loss + '33' }]}>
                <Text style={[styles.roundCode, { color: r.won ? Colors.win : Colors.loss }]}>{r.code}</Text>
                <Text style={styles.roundNum}>{r.num}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.legend}>{t('✕ hạ hết · ✹ nổ bom · ◆ gỡ bom · ⏱ hết giờ')}</Text>
        </View>
      )}

      {view.groups.map((g) => (
        <View key={g.key} style={styles.card}>
          <SectionHeader
            label={g.key === 'mine' ? t('ĐỘI CỦA BẠN') : g.key === 'enemy' ? t('ĐỘI ĐỊCH') : t('NGƯỜI CHƠI')}
          />
          <View style={styles.tableHead}>
            <Text style={[styles.th, styles.colName]}>{t('Người chơi')}</Text>
            <Text style={[styles.th, styles.colKda]}>K / D / A</Text>
            <Text style={[styles.th, styles.colNum]}>ACS</Text>
            <Text style={[styles.th, styles.colNum]}>HS%</Text>
          </View>
          {g.players.map((p) => (
            <View key={p.subject} style={[styles.playerRow, p.isMe && styles.meRow]}>
              <View style={[styles.colName, styles.nameCell]}>
                {p.agentIcon ? (
                  <Image source={p.agentIcon} style={styles.agent} cachePolicy="memory-disk" />
                ) : (
                  <View style={styles.agent} />
                )}
                <View style={styles.nameText}>
                  <Text style={[styles.playerName, p.isMe && styles.meText]} numberOfLines={1}>
                    {/* Riot hides other players' Riot IDs → show the agent name. */}
                    {p.isMe ? t('Bạn') : p.name || p.agentName || t('Người chơi')}
                  </Text>
                  {p.rankIcon ? <Image source={p.rankIcon} style={styles.rank} cachePolicy="memory-disk" /> : null}
                </View>
              </View>
              <Text style={[styles.cell, styles.colKda]}>
                {p.kills} / {p.deaths} / {p.assists}
              </Text>
              <Text style={[styles.cell, styles.colNum, styles.bold]}>{p.acs}</Text>
              <Text style={[styles.cell, styles.colNum]}>{p.hs === null ? '—' : `${p.hs}%`}</Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';

export default function MatchDetailScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  return (
    <LoginGate title={t('Chi tiết trận')}>
      {isPro ? (
        <MatchDetailContent />
      ) : (
        <View style={styles.center}>
          <ProUpsell
            title={t('Chi tiết trận đấu')}
            body={t('Bảng điểm 2 đội, diễn biến từng round, HS% và ADR của bạn có trong gói Pro.')}
          />
        </View>
      )}
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  hero: {
    height: 120,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderLeftWidth: 6,
    backgroundColor: Colors.surface,
  },
  heroShade: { ...StyleSheet.absoluteFill, backgroundColor: Colors.background + 'AA' },
  heroContent: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: Spacing.lg, gap: Spacing.md },
  heroText: { flex: 1, gap: 4 },
  mapName: { ...Type.title, fontSize: 24, textTransform: 'uppercase', letterSpacing: 1 },
  heroMeta: { ...Type.caption, color: Colors.text },
  scoreBox: { alignItems: 'flex-end' },
  score: { ...Type.number, fontSize: 30 },
  resultLabel: { fontSize: 12, fontWeight: '900', letterSpacing: 2 },
  tiles: { flexDirection: 'row', gap: Spacing.sm },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  rounds: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  round: { width: 30, height: 38, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center' },
  roundCode: { fontSize: 13, fontWeight: '900' },
  roundNum: { fontSize: 9, color: Colors.textMuted, fontVariant: ['tabular-nums'] },
  legend: { ...Type.caption, fontSize: 11 },
  tableHead: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.xs },
  th: { color: Colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: Spacing.xs,
    borderRadius: Radius.sm,
  },
  meRow: { backgroundColor: Colors.accentMuted },
  colName: { flex: 1 },
  colKda: { width: 92, textAlign: 'center' },
  colNum: { width: 44, textAlign: 'right' },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  agent: { width: 30, height: 30, borderRadius: 4, backgroundColor: Colors.surfaceAlt },
  nameText: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4 },
  playerName: { color: Colors.text, fontSize: 13, fontWeight: '700', flexShrink: 1 },
  meText: { color: Colors.accent },
  rank: { width: 16, height: 16 },
  cell: { color: Colors.text, fontSize: 13, fontVariant: ['tabular-nums'] },
  bold: { fontWeight: '900' },
});
