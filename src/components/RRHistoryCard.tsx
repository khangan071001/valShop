import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { ProUpsell } from '@/components/ProUpsell';
import { Skeleton } from '@/components/ui/Skeleton';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { useRRHistory } from '@/services/riotQueries';

const CHART_HEIGHT = 96;

/**
 * Bar chart of RR per ranked match (old → new, left → right): green bar = gain, red = loss,
 * grey bar = placement match. Total RR and the number of up/down matches are shown above.
 */
export function RRHistoryCard() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const query = useRRHistory();
  const isPro = useProStore((s) => s.isPro);

  const view = useMemo(() => {
    const matches = [...(query.data?.Matches ?? [])].reverse();
    if (matches.length === 0) return null;
    const maxAbs = Math.max(10, ...matches.map((m) => Math.abs(m.RankedRatingEarned)));
    let net = 0;
    let up = 0;
    let down = 0;
    for (const m of matches) {
      if (m.IsPlacementMatch) continue;
      net += m.RankedRatingEarned;
      if (m.RankedRatingEarned > 0) up++;
      else if (m.RankedRatingEarned < 0) down++;
    }
    const first = matches[0]!;
    const last = matches[matches.length - 1]!;
    return { matches, maxAbs, net, up, down, first, last };
  }, [query.data]);

  if (!isPro) {
    return (
      <ProUpsell
        compact
        title={t('Biểu đồ RR 20 trận')}
        body={t('Xem RR tăng/giảm từng trận xếp hạng và tổng tiến trình trong gói Pro.')}
      />
    );
  }
  if (query.isPending) return <Skeleton height={CHART_HEIGHT + 60} />;
  if (query.isError && !query.data) return <Text style={styles.muted}>{describeRiotError(query.error)}</Text>;
  if (!view) return <Text style={styles.muted}>{t('Chưa có trận xếp hạng nào gần đây.')}</Text>;

  const tierName = (tier: number) => index?.rankTiers[tier]?.tierName ?? '—';
  const netColor = view.net > 0 ? Colors.win : view.net < 0 ? Colors.loss : Colors.text;

  return (
    <View style={styles.wrap}>
      <View style={styles.summary}>
        <Text style={[styles.net, { color: netColor }]}>
          {view.net > 0 ? '+' : ''}
          {view.net} RR
        </Text>
        <Text style={styles.muted}>
          {t('{n} trận · {up} lên · {down} xuống', { n: view.matches.length, up: view.up, down: view.down })}
        </Text>
      </View>

      <View style={styles.chart}>
        <View style={styles.baseline} />
        {view.matches.map((m) => {
          const h = Math.max(3, (Math.abs(m.RankedRatingEarned) / view.maxAbs) * (CHART_HEIGHT / 2 - 4));
          const color = m.IsPlacementMatch ? Colors.textDim : m.RankedRatingEarned >= 0 ? Colors.win : Colors.loss;
          return (
            <View key={m.MatchID} style={styles.col}>
              <View style={styles.half}>
                {m.RankedRatingEarned >= 0 && <View style={[styles.bar, { height: h, backgroundColor: color }]} />}
              </View>
              <View style={[styles.half, styles.halfBottom]}>
                {m.RankedRatingEarned < 0 && <View style={[styles.bar, { height: h, backgroundColor: color }]} />}
              </View>
            </View>
          );
        })}
      </View>

      <View style={styles.axis}>
        <Text style={styles.axisText}>
          {tierName(view.first.TierBeforeUpdate)} · {view.first.RankedRatingBeforeUpdate} RR
        </Text>
        <Text style={styles.axisText}>→</Text>
        <Text style={[styles.axisText, styles.axisNow]}>
          {tierName(view.last.TierAfterUpdate)} · {view.last.RankedRatingAfterUpdate} RR
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.sm },
  summary: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: Spacing.sm },
  net: { ...Type.number, fontSize: 22 },
  muted: { ...Type.caption, fontSize: 12 },
  chart: {
    height: CHART_HEIGHT,
    flexDirection: 'row',
    gap: 3,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
  },
  baseline: { position: 'absolute', left: 0, right: 0, top: CHART_HEIGHT / 2, height: 1, backgroundColor: Colors.border },
  col: { flex: 1 },
  half: { flex: 1, justifyContent: 'flex-end' },
  halfBottom: { justifyContent: 'flex-start' },
  bar: { width: '100%', borderRadius: 2 },
  axis: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  axisText: { ...Type.caption, fontSize: 11 },
  axisNow: { color: Colors.text, fontWeight: '800' },
});
