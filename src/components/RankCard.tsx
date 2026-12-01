import { Image } from 'expo-image';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { getCurrentActUuid, getRankTier, useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { useMMR } from '@/services/riotQueries';
import type { MMRResponse } from '@/types/riot';

function summarize(mmr: MMRResponse, index: AssetIndex | undefined) {
  const actUuid = getCurrentActUuid(undefined, index);
  const seasonal = actUuid ? mmr.QueueSkills.competitive?.SeasonalInfoBySeasonID?.[actUuid] : undefined;
  const latest = mmr.LatestCompetitiveUpdate;

  // Ưu tiên dữ liệu của Act hiện tại; nếu chưa đánh trận nào trong Act thì dùng lần cập nhật gần nhất.
  const tier = seasonal?.CompetitiveTier ?? latest?.TierAfterUpdate ?? 0;
  const rr = seasonal?.RankedRating ?? latest?.RankedRatingAfterUpdate ?? 0;
  return {
    tier,
    rr,
    wins: seasonal?.NumberOfWinsWithPlacements,
    games: seasonal?.NumberOfGames,
    leaderboard: seasonal?.LeaderboardRank,
    lastDelta: latest?.RankedRatingEarned,
  };
}

export function RankCard() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const mmr = useMMR();

  if (mmr.isPending) return <ActivityIndicator color={Colors.accent} />;
  if (mmr.isError) return <Text style={styles.error}>{describeRiotError(mmr.error)}</Text>;

  const s = summarize(mmr.data, index);
  const tier = getRankTier(s.tier, index);
  const color = tier ? `#${tier.color.slice(0, 6)}` : Colors.text;
  const unranked = s.tier < 3;

  return (
    <View style={styles.row}>
      {tier?.largeIcon ? <Image source={tier.largeIcon} style={styles.icon} contentFit="contain" /> : null}
      <View style={styles.info}>
        <Text style={[styles.tierName, { color }]}>{tier?.tierName ?? t('Không rõ')}</Text>
        {!unranked && (
          <>
            <View style={styles.rrBar}>
              <View style={[styles.rrFill, { width: `${Math.min(100, s.rr)}%`, backgroundColor: color }]} />
            </View>
            <Text style={styles.rr}>
              {s.rr} RR
              {s.lastDelta !== undefined && s.lastDelta !== 0 && (
                <Text style={{ color: s.lastDelta > 0 ? '#4CD3A1' : Colors.accent }}>
                  {'  '}
                  {s.lastDelta > 0 ? '+' : ''}
                  {t('{delta} trận gần nhất', { delta: s.lastDelta })}
                </Text>
              )}
            </Text>
          </>
        )}
        {s.games !== undefined && (
          <Text style={styles.muted}>
            {t('Act này: {wins} thắng / {games} trận', { wins: s.wins ?? 0, games: s.games })}
            {s.leaderboard ? t(' · Hạng #{rank}', { rank: s.leaderboard }) : ''}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.lg },
  icon: { width: 72, height: 72 },
  info: { flex: 1, gap: 6 },
  tierName: { fontSize: 20, fontWeight: '900', letterSpacing: 1 },
  rrBar: { height: 6, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, overflow: 'hidden' },
  rrFill: { height: '100%' },
  rr: { color: Colors.text, fontWeight: '700' },
  muted: { color: Colors.textMuted, fontSize: 12 },
  error: { color: Colors.accent },
});
