import { Image } from 'expo-image';
import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatTile } from '@/components/ui/StatTile';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { getCurrentActUuid, getRankTier, useAssetIndex } from '@/services/assetMapper';
import { aggregateDeep, useDeepMatches, useSeasonRR } from '@/services/deepAnalysis';

const pct = (won: number, played: number) => (played ? Math.round((won / played) * 100) : null);
const rateColor = (p: number | null) => (p === null ? undefined : p >= 50 ? Colors.win : Colors.loss);

/** Deep analysis (Pro): attack/defense, round openings, clutches, weapons. `matchIds` follows the currently selected mode filter. */
function DeepAnalysisBase({ matchIds }: { matchIds: string[] }) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const deep = useDeepMatches(matchIds);
  const agg = useMemo(() => aggregateDeep(deep.matches), [deep.matches]);

  const weapons = useMemo(() => {
    const byId = new Map((index?.weapons ?? []).map((w) => [w.uuid.toLowerCase(), w]));
    return [...agg.weapons.entries()]
      .map(([id, w]) => {
        const shots = w.hs + w.bs + w.ls;
        const info = byId.get(id);
        return { id, name: info?.displayName ?? '?', icon: info?.displayIcon ?? null, ...w, shots, hsPct: shots ? Math.round((w.hs / shots) * 100) : null };
      })
      .filter((w) => w.kills > 0 || w.shots >= 10)
      .sort((a, b) => b.kills - a.kills || b.shots - a.shots)
      .slice(0, 8);
  }, [agg.weapons, index]);

  if (deep.matches.length === 0) {
    return deep.loading ? <Skeleton height={220} /> : null;
  }

  const atk = pct(agg.atk.won, agg.atk.played);
  const def = pct(agg.def.won, agg.def.played);
  const duels = agg.fb + agg.fd;
  const fbRate = duels ? Math.round((agg.fb / duels) * 100) : null;
  const totalShots = weapons.reduce((s, w) => s + w.shots, 0);
  const totalHs = weapons.reduce((s, w) => s + w.hs, 0);

  return (
    <>
      <View style={styles.card}>
        <SectionHeader label={t('TẤN CÔNG / PHÒNG THỦ')} />
        <View style={styles.tiles}>
          <StatTile label={t('Tấn công')} value={atk === null ? '—' : `${atk}%`} color={rateColor(atk)} hint={t('{w}/{n} round', { w: agg.atk.won, n: agg.atk.played })} />
          <StatTile label={t('Phòng thủ')} value={def === null ? '—' : `${def}%`} color={rateColor(def)} hint={t('{w}/{n} round', { w: agg.def.won, n: agg.def.played })} />
        </View>
        {atk !== null && def !== null && Math.abs(atk - def) >= 10 && (
          <Text style={styles.insight}>
            {atk > def ? t('Bạn mạnh hơn rõ rệt khi tấn công.') : t('Bạn mạnh hơn rõ rệt khi phòng thủ.')}
          </Text>
        )}
      </View>

      <View style={styles.card}>
        <SectionHeader label={t('MỞ ĐẦU ROUND & CLUTCH')} />
        <View style={styles.tiles}>
          <StatTile label="First Blood" value={String(agg.fb)} color={Colors.win} />
          <StatTile label="First Death" value={String(agg.fd)} color={Colors.loss} />
          <StatTile label={t('Tỉ lệ FB')} value={fbRate === null ? '—' : `${fbRate}%`} color={rateColor(fbRate)} />
        </View>
        <Text style={styles.insight}>
          {t('Clutch: thắng {w}/{n} lần bị bỏ lại một mình', { w: agg.clutchTotalWon, n: agg.clutchAttempts })}
        </Text>
        {agg.clutchTotalWon > 0 && (
          <View style={styles.clutchRow}>
            {[1, 2, 3, 4, 5].map((n) =>
              agg.clutchWon[n] ? (
                <View key={n} style={styles.clutchChip}>
                  <Text style={styles.clutchText}>
                    1v{n} ×{agg.clutchWon[n]}
                  </Text>
                </View>
              ) : null,
            )}
          </View>
        )}
      </View>

      {weapons.length > 0 && (
        <View style={styles.card}>
          <SectionHeader label={t('THEO SÚNG')} />
          <Text style={styles.caption}>
            {t('HS% chung: {p}% · tính theo súng chính mua trong round', {
              p: totalShots ? Math.round((totalHs / totalShots) * 100) : 0,
            })}
          </Text>
          <View style={styles.head}>
            <Text style={[styles.th, styles.flex]}>{t('Súng')}</Text>
            <Text style={[styles.th, styles.num]}>{t('HẠ GỤC')}</Text>
            <Text style={[styles.th, styles.num]}>HS%</Text>
          </View>
          {weapons.map((w) => (
            <View key={w.id} style={styles.row}>
              {w.icon ? <Image source={w.icon} style={styles.icon} contentFit="contain" cachePolicy="memory-disk" /> : <View style={styles.icon} />}
              <Text style={[styles.name, styles.flex]} numberOfLines={1}>
                {w.name}
              </Text>
              <Text style={styles.num}>{w.kills}</Text>
              <Text style={[styles.num, { color: w.hsPct !== null && w.hsPct >= 25 ? Colors.win : Colors.text }]}>
                {w.hsPct === null ? '—' : `${w.hsPct}%`}
              </Text>
            </View>
          ))}
        </View>
      )}
      {deep.loading && <Text style={styles.caption}>{t('Đang tải thêm chi tiết trận…')}</Text>}
    </>
  );
}
export const DeepAnalysis = memo(DeepAnalysisBase);

/** Season RR (current Act): net RR, wins/losses, peak rank, cumulative RR line. */
function SeasonRRCardBase() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const actUuid = index ? getCurrentActUuid(undefined, index) : undefined;
  const season = useSeasonRR(actUuid);
  const s = season.summary;

  if (!s) return season.isFetching ? <Skeleton height={160} /> : null;
  const peak = getRankTier(s.peak.TierAfterUpdate, index);
  const min = Math.min(0, ...s.points);
  const max = Math.max(1, ...s.points);
  const range = max - min || 1;

  return (
    <View style={styles.card}>
      <SectionHeader label={t('RR CẢ MÙA (ACT HIỆN TẠI)')} />
      <View style={styles.tiles}>
        <StatTile label={t('Tổng RR')} value={`${s.net > 0 ? '+' : ''}${s.net}`} color={s.net >= 0 ? Colors.win : Colors.loss} />
        <StatTile label={t('Trận')} value={String(s.count)} hint={t('{w} lên · {l} xuống', { w: s.wins, l: s.losses })} />
        <StatTile label={t('Cao nhất')} value={peak?.tierName ?? '—'} />
      </View>
      <View style={styles.chart}>
        <View style={[styles.zero, { bottom: `${((0 - min) / range) * 100}%` }]} />
        {s.points.map((p, i) => (
          <View
            key={i}
            style={[
              styles.dot,
              {
                left: `${s.points.length > 1 ? (i / (s.points.length - 1)) * 100 : 50}%`,
                bottom: `${((p - min) / range) * 100}%`,
                backgroundColor: p >= 0 ? Colors.win : Colors.loss,
              },
            ]}
          />
        ))}
      </View>
      <Text style={styles.caption}>
        {season.isFetching ? t('Đang cập nhật…') : t('Lưu trên máy, mỗi lần mở chỉ tải thêm trận mới (tối đa 160 trận gần nhất).')}
      </Text>
    </View>
  );
}
export const SeasonRRCard = memo(SeasonRRCardBase);

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  tiles: { flexDirection: 'row', gap: Spacing.sm },
  insight: { ...Type.body, fontSize: 14 },
  caption: { ...Type.caption, fontSize: 11 },
  clutchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  clutchChip: { backgroundColor: Colors.win + '22', borderRadius: Radius.sm, paddingHorizontal: Spacing.sm, paddingVertical: 3 },
  clutchText: { color: Colors.win, fontWeight: '800', fontSize: 12 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.xs },
  th: { color: Colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 4, paddingHorizontal: Spacing.xs },
  icon: { width: 56, height: 20 },
  name: { color: Colors.text, fontSize: 14, fontWeight: '700' },
  num: { width: 56, textAlign: 'right', color: Colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  chart: { height: 90, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, marginHorizontal: 4 },
  zero: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: Colors.border },
  dot: { position: 'absolute', width: 5, height: 5, borderRadius: 3, marginLeft: -2, marginBottom: -2 },
});
