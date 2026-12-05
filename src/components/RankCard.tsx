import { Image } from 'expo-image';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { Skeleton } from '@/components/ui/Skeleton';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { getRankTier, useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { buildRankWidgetProps, summarizeMMR } from '@/services/rankWidget';
import { useMMR } from '@/services/riotQueries';
import { updateRankWidget } from '@/services/widgetSync';
import { useAuthStore } from '@/store/useAuthStore';

/** Rank tiers Immortal 1 and above (24 = Immortal 1 … 27 = Radiant). */
const IMMORTAL_TIER = 24;

export function RankCard() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const mmr = useMMR();
  const isPro = useProStore((s) => s.isPro);
  const account = useAuthStore((s) => (s.activePuuid ? s.accounts[s.activePuuid] : undefined));

  // Rank widget (Android, Pro): update whenever new rank data arrives for the active account.
  useEffect(() => {
    if (!mmr.data || !index || !account) return;
    updateRankWidget(buildRankWidgetProps(mmr.data, index, account, isPro));
  }, [mmr.data, index, account, isPro, t]);

  if (mmr.isPending) {
    return (
      <View style={styles.row}>
        <Skeleton width={88} height={88} radius={44} />
        <View style={styles.info}>
          <Skeleton width="60%" height={22} />
          <Skeleton height={10} />
          <Skeleton width="40%" height={14} />
        </View>
      </View>
    );
  }
  if (mmr.isError && !mmr.data) return <Text style={styles.error}>{describeRiotError(mmr.error)}</Text>;

  const s = summarizeMMR(mmr.data, index);
  const tier = getRankTier(s.tier, index);
  const color = tier ? `#${tier.color.slice(0, 6)}` : Colors.text;
  const unranked = s.tier < 3;
  const delta = s.lastDelta ?? 0;

  return (
    <View style={styles.row}>
      <View style={[styles.iconWrap, { backgroundColor: color + '1F', borderColor: color + '66' }]}>
        {tier?.largeIcon ? (
          <Image source={tier.largeIcon} style={styles.icon} contentFit="contain" cachePolicy="memory-disk" />
        ) : null}
      </View>
      <View style={styles.info}>
        <Text style={[styles.tierName, { color }]} numberOfLines={1} adjustsFontSizeToFit>
          {tier?.tierName ?? t('Không rõ')}
        </Text>
        {!unranked && (
          <>
            <View style={styles.rrBar}>
              <View style={[styles.rrFill, { width: `${Math.min(100, s.rr)}%`, backgroundColor: color }]} />
            </View>
            <View style={styles.rrRow}>
              <Text style={styles.rr}>
                {s.rr}
                {/* Immortal / Radiant have no 100 RR cap (RR accumulates, can be > 100). */}
                <Text style={styles.rrMax}>{s.tier >= IMMORTAL_TIER ? ' RR' : ' / 100 RR'}</Text>
              </Text>
              {delta !== 0 && (
                <View style={[styles.delta, { backgroundColor: (delta > 0 ? Colors.win : Colors.loss) + '26' }]}>
                  <Text style={[styles.deltaText, { color: delta > 0 ? Colors.win : Colors.loss }]}>
                    {delta > 0 ? '+' : ''}
                    {t('{delta} RR trận vừa rồi', { delta })}
                  </Text>
                </View>
              )}
            </View>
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
  iconWrap: {
    width: 88,
    height: 88,
    borderRadius: 44,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { width: 68, height: 68 },
  info: { flex: 1, gap: Spacing.sm },
  tierName: { ...Type.title, fontSize: 22, letterSpacing: 1, textTransform: 'uppercase' },
  rrBar: { height: 10, backgroundColor: Colors.surfaceAlt, borderRadius: 5, overflow: 'hidden' },
  rrFill: { height: '100%', borderRadius: 5 },
  rrRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, flexWrap: 'wrap' },
  rr: { ...Type.number, fontSize: 18 },
  rrMax: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  delta: { borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  deltaText: { fontSize: 11, fontWeight: '900' },
  muted: { ...Type.caption, fontSize: 12 },
  error: { color: Colors.accent },
});
