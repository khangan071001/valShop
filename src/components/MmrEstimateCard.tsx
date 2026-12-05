import { Image } from 'expo-image';
import { useEffect, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { MmrTrendChart } from '@/components/MmrTrendChart';
import { ProUpsell } from '@/components/ProUpsell';
import { Skeleton } from '@/components/ui/Skeleton';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { estimateMmr, MIN_EACH, mmrTrend } from '@/services/mmrEstimate';
import { computeMmr, pushMmrWidget } from '@/services/mmrWidget';
import { useProStore } from '@/services/pro';
import { useRRHistory } from '@/services/riotQueries';
import { useAuthStore } from '@/store/useAuthStore';

const VERDICT = {
  higher: { label: 'MMR cao hơn rank — thắng được nhiều RR, rank sẽ lên nhanh', color: Colors.win },
  same: { label: 'MMR ngang rank hiện tại', color: Colors.text },
  lower: { label: 'MMR thấp hơn rank — thắng được ít RR, cần thắng đều để giữ rank', color: Colors.loss },
} as const;

const CONFIDENCE = {
  low: 'Độ tin cậy: thấp (ít trận)',
  medium: 'Độ tin cậy: trung bình',
  high: 'Độ tin cậy: khá',
} as const;

/**
 * "MMR estimate" card (Pro): approximate rank of the hidden MMR from recent RR gains/losses.
 * Riot never publishes the real MMR — the card says so explicitly.
 */
export function MmrEstimateCard() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const puuid = useAuthStore((s) => s.puuid);
  const { data: index } = useAssetIndex();
  const history = useRRHistory();

  const { estimate, trend } = useMemo(() => {
    const recent = history.data?.Matches ?? [];
    // Merged with the season history and every match kept on the device, so the trend grows past Riot's ~20 matches.
    if (puuid && isPro) return computeMmr(puuid, recent);
    return { estimate: estimateMmr(recent), trend: mmrTrend(recent) };
  }, [history.data, puuid, isPro]);

  // Keep the home-screen MMR widget in sync with what the card shows.
  const account = useAuthStore((s) => (s.activePuuid ? s.accounts[s.activePuuid] : undefined));
  useEffect(() => {
    if (history.data) pushMmrWidget(estimate, trend, index, account, isPro);
  }, [estimate, trend, index, account, isPro, history.data]);

  if (!isPro) {
    return (
      <ProUpsell
        compact
        title={t('Ước tính MMR (Elo)')}
        body={t('Ước tính MMR (Elo) ẩn của bạn so với rank hiện tại, dựa trên RR cộng / trừ mỗi trận — có trong gói Pro.')}
      />
    );
  }
  if (history.isPending) return <Skeleton height={120} />;
  if (!estimate) {
    return (
      <Text style={styles.muted}>
        {t('Cần ít nhất {n} trận thắng và {n} trận thua xếp hạng trong Act này để ước tính MMR (Elo).', { n: MIN_EACH })}
      </Text>
    );
  }

  const tierName = (tier: number) => index?.rankTiers[tier]?.tierName ?? '—';
  const est = index?.rankTiers[estimate.estimatedTier];
  const cur = index?.rankTiers[estimate.tier];
  const color = est ? `#${est.color.slice(0, 6)}` : Colors.text;
  const verdict = VERDICT[estimate.verdict];
  const offset =
    estimate.offsetTiers === 0
      ? t('ngang rank')
      : estimate.offsetTiers > 0
        ? t('cao hơn ~{n} bậc', { n: estimate.offsetTiers })
        : t('thấp hơn ~{n} bậc', { n: -estimate.offsetTiers });

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={[styles.iconWrap, { borderColor: color + '66', backgroundColor: color + '1F' }]}>
          {est?.largeIcon ? (
            <Image source={est.largeIcon} style={styles.icon} contentFit="contain" cachePolicy="memory-disk" />
          ) : null}
        </View>
        <View style={styles.flex}>
          <Text style={styles.kicker}>{t('MMR (ELO) ƯỚC TÍNH')}</Text>
          <Text style={[styles.tier, { color }]} numberOfLines={1} adjustsFontSizeToFit>
            ≈ {est?.tierName ?? '—'}
          </Text>
          <Text style={styles.muted}>
            {t('Rank hiện tại: {rank}', { rank: cur?.tierName ?? '—' })} · {offset}
          </Text>
        </View>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: Colors.win }]}>+{Math.round(estimate.avgWin)}</Text>
          <Text style={styles.statLabel}>{t('RR thắng TB ({n} trận)', { n: estimate.wins })}</Text>
        </View>
        <View style={styles.stat}>
          <Text style={[styles.statValue, { color: Colors.loss }]}>−{Math.round(estimate.avgLoss)}</Text>
          <Text style={styles.statLabel}>{t('RR thua TB ({n} trận)', { n: estimate.losses })}</Text>
        </View>
      </View>

      {trend.length >= 2 && <MmrTrendChart points={trend} tierName={tierName} />}

      <Text style={[styles.verdict, { color: verdict.color }]}>{t(verdict.label)}</Text>
      <Text style={styles.muted}>{t('MMR (hay Elo) là điểm trình độ ẩn Riot dùng để ghép trận và quyết định mỗi trận bạn được cộng / trừ bao nhiêu RR.')}</Text>
      <Text style={styles.note}>
        {t(CONFIDENCE[estimate.confidence])} · {t('Chỉ là ước tính từ RR cộng / trừ — Riot không công bố MMR thật.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flex: { flex: 1, gap: 2 },
  iconWrap: { width: 64, height: 64, borderRadius: 32, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  icon: { width: 48, height: 48 },
  kicker: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  tier: { ...Type.title, fontSize: 20, textTransform: 'uppercase' },
  stats: { flexDirection: 'row', gap: Spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { ...Type.number, fontSize: 20 },
  statLabel: { ...Type.caption, fontSize: 11 },
  verdict: { fontSize: 13, fontWeight: '800' },
  muted: { ...Type.caption, fontSize: 12 },
  note: { color: Colors.textDim, fontSize: 11 },
});
