import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useMemo } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { LoginGate } from '@/components/LoginGate';
import { ProBadge } from '@/components/ProUpsell';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/StateView';
import { StatTile } from '@/components/ui/StatTile';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { translate, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { QUEUE_LABEL, useRecentMatches, type MatchSummary } from '@/services/matches';

const RESULT_STYLE = {
  win: { label: 'THẮNG', color: Colors.win },
  loss: { label: 'THUA', color: Colors.loss },
  draw: { label: 'HÒA', color: Colors.draw },
} as const;

const MVP_COLOR = '#FAD663';

function timeAgo(ms: number) {
  const diff = Date.now() - ms;
  const h = Math.floor(diff / 3_600_000);
  if (h < 1) return translate('{n} phút trước', { n: Math.max(1, Math.floor(diff / 60_000)) });
  if (h < 24) return translate('{n} giờ trước', { n: h });
  return translate('{n} ngày trước', { n: Math.floor(h / 24) });
}

/** K/D color for an at-a-glance "played well or badly": ≥1.2 green, <0.8 red, otherwise neutral. */
function kdColor(kd: number) {
  if (kd >= 1.2) return Colors.win;
  if (kd < 0.8) return Colors.loss;
  return Colors.text;
}

/** memo: 15 matches load in parallel → each arriving match only renders its new row, not the whole list. */
const MatchRow = memo(function MatchRow({ match }: { match: MatchSummary }) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const map = index?.mapsByUrl[match.mapUrl];
  const agent = index?.agents[match.agentId.toLowerCase()] ?? index?.agents[match.agentId];
  const result = match.result ? RESULT_STYLE[match.result] : null;
  const kdValue = match.deaths ? match.kills / match.deaths : match.kills;
  const acs = match.rounds ? Math.round(match.score / match.rounds) : 0;
  const isMvp = match.placement === 1;
  const accent = result?.color ?? Colors.border;

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/match/[id]', params: { id: match.matchId } })}
      style={({ pressed }) => [styles.row, { borderLeftColor: accent }, pressed && styles.pressed]}>
      {map?.listViewIcon ? (
        <Image source={map.listViewIcon} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
      ) : null}
      <View style={styles.overlay} />
      <View style={styles.rowContent}>
        <View style={[styles.agentFrame, { borderColor: accent }]}>
          {agent?.displayIconSmall ? (
            <Image source={agent.displayIconSmall} style={styles.agent} cachePolicy="memory-disk" />
          ) : null}
        </View>

        <View style={styles.info}>
          <View style={styles.titleLine}>
            <Text style={styles.map} numberOfLines={1}>
              {map?.displayName ?? t('Bản đồ')}
            </Text>
            {isMvp && (
              <View style={styles.mvp}>
                <Text style={styles.mvpText}>MVP</Text>
              </View>
            )}
          </View>
          <Text style={styles.meta} numberOfLines={1}>
            {t(QUEUE_LABEL[match.queueId] ?? match.queueId)} · {timeAgo(match.startedAt)}
          </Text>
          <View style={styles.statsLine}>
            <Text style={styles.kda}>
              {match.kills}
              <Text style={styles.kdaSep}> / </Text>
              {match.deaths}
              <Text style={styles.kdaSep}> / </Text>
              {match.assists}
            </Text>
            <Text style={[styles.tag, { color: kdColor(kdValue) }]}>K/D {kdValue.toFixed(2)}</Text>
            <Text style={styles.tag}>ACS {acs}</Text>
          </View>
        </View>

        <View style={styles.resultBox}>
          {match.teamRounds !== null ? (
            <Text style={[styles.score, { color: accent }]}>
              {match.teamRounds}–{match.enemyRounds}
            </Text>
          ) : null}
          {result ? <Text style={[styles.result, { color: result.color }]}>{t(result.label)}</Text> : null}
          {!isMvp && (
            <Text style={styles.place}>
              #{match.placement}/{match.playerCount}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
});

const renderMatch = ({ item }: { item: MatchSummary }) => <MatchRow match={item} />;

/** Placeholder frame with the correct layout while loading. */
function MatchesSkeleton() {
  return (
    <View style={styles.skeleton}>
      <View style={styles.summary}>
        <Skeleton height={78} style={styles.flex} />
        <Skeleton height={78} style={styles.flex} />
        <Skeleton height={78} style={styles.flex} />
      </View>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <Skeleton key={i} height={92} radius={0} />
      ))}
    </View>
  );
}

function MatchesContent() {
  const t = useT();
  const { history, matches, loadingDetails } = useRecentMatches();

  const summary = useMemo(() => {
    const decided = matches.filter((m) => m.result === 'win' || m.result === 'loss');
    const wins = decided.filter((m) => m.result === 'win').length;
    const kills = matches.reduce((n, m) => n + m.kills, 0);
    const deaths = matches.reduce((n, m) => n + m.deaths, 0);
    return {
      winRate: decided.length ? Math.round((wins / decided.length) * 100) : null,
      kd: deaths ? (kills / deaths).toFixed(2) : '—',
      count: matches.length,
    };
  }, [matches]);

  // Display only: the recent win/loss streak (newest on the left) and the win/loss counts.
  const form = matches.slice(0, 10).map((m) => m.result);
  const wins = matches.filter((m) => m.result === 'win').length;
  const losses = matches.filter((m) => m.result === 'loss').length;

  if (history.isPending) return <MatchesSkeleton />;
  if (history.isError && !history.data) {
    return <ErrorState message={describeRiotError(history.error)} onRetry={() => history.refetch()} />;
  }

  const winRateColor =
    summary.winRate === null ? undefined : summary.winRate >= 50 ? Colors.win : Colors.loss;

  return (
    <FlatList
      data={matches}
      keyExtractor={(m) => m.matchId}
      renderItem={renderMatch}
      contentContainerStyle={styles.list}
      refreshControl={
        <RefreshControl
          refreshing={history.isRefetching}
          onRefresh={() => {
            history.refetch();
          }}
          tintColor={Colors.accent}
        />
      }
      ListHeaderComponent={
        summary.count > 0 ? (
          <View style={styles.header}>
            <View style={styles.summary}>
              <StatTile
                label={t('Tỉ lệ thắng')}
                value={summary.winRate === null ? '—' : `${summary.winRate}%`}
                color={winRateColor}
                hint={t('{w}T · {l}B', { w: wins, l: losses })}
              />
              <StatTile label="K/D" value={summary.kd} color={summary.kd === '—' ? undefined : kdColor(Number(summary.kd))} />
              <StatTile label={t('Trận')} value={String(summary.count)} />
            </View>
            <Pressable
              onPress={() => router.push('/analysis')}
              style={({ pressed }) => [styles.analysisLink, pressed && styles.pressed]}>
              <Text style={styles.analysisText}>{t('PHÂN TÍCH THEO MAP & ĐẶC VỤ ›')}</Text>
              <ProBadge />
            </Pressable>
            <SectionHeader
              label={t('PHONG ĐỘ')}
              right={
                <View style={styles.form}>
                  {form.map((r, i) => (
                    <View
                      key={i}
                      style={[styles.formDot, { backgroundColor: r ? RESULT_STYLE[r].color : Colors.border }]}
                    />
                  ))}
                </View>
              }
            />
          </View>
        ) : undefined
      }
      ListFooterComponent={
        loadingDetails ? (
          <View style={styles.footer}>
            <Skeleton height={92} radius={0} />
            <Skeleton height={92} radius={0} />
          </View>
        ) : undefined
      }
      ListEmptyComponent={
        loadingDetails ? undefined : (
          <EmptyState
            icon="⌖"
            title={t('Chưa có trận nào gần đây.')}
            body={t('Chơi vài trận rồi kéo xuống để làm mới.')}
          />
        )
      }
    />
  );
}

export default function MatchesScreen() {
  const t = useT();
  return (
    <LoginGate title={t('Lịch sử đấu')}>
      <MatchesContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.85 },
  analysisLink: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  analysisText: { color: Colors.text, fontSize: 13, fontWeight: '800', letterSpacing: 1 },
  flex: { flex: 1 },
  skeleton: { padding: Spacing.lg, gap: Spacing.sm },
  list: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: Spacing.xxl * 2 },
  header: { gap: Spacing.md, marginBottom: Spacing.sm },
  summary: { flexDirection: 'row', gap: Spacing.sm },
  form: { flexDirection: 'row', gap: 4 },
  formDot: { width: 14, height: 14, borderRadius: 3 },
  footer: { gap: Spacing.sm, marginTop: Spacing.sm },
  row: {
    minHeight: 92,
    overflow: 'hidden',
    borderLeftWidth: 6,
    // Single-edge color strip → no rounded corners.
    borderRadius: 0,
    backgroundColor: Colors.surface,
  },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: Colors.background + 'D9' },
  rowContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.md,
    gap: Spacing.md,
  },
  agentFrame: {
    width: 52,
    height: 52,
    borderRadius: Radius.sm,
    borderWidth: 1,
    backgroundColor: Colors.surfaceAlt,
    overflow: 'hidden',
  },
  agent: { width: '100%', height: '100%' },
  info: { flex: 1, gap: 3 },
  titleLine: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  map: { ...Type.subtitle, textTransform: 'uppercase', letterSpacing: 1, flexShrink: 1 },
  mvp: { backgroundColor: MVP_COLOR, borderRadius: Radius.sm, paddingHorizontal: 5, paddingVertical: 1 },
  mvpText: { color: '#3A2C00', fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  meta: { ...Type.caption, fontSize: 12 },
  statsLine: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.sm, flexWrap: 'wrap' },
  kda: { ...Type.number, fontSize: 17 },
  kdaSep: { color: Colors.textDim, fontWeight: '700' },
  tag: { ...Type.number, fontSize: 12, color: Colors.textMuted },
  resultBox: { alignItems: 'flex-end', gap: 1, minWidth: 64 },
  score: { ...Type.number, fontSize: 22 },
  result: { fontSize: 11, fontWeight: '900', letterSpacing: 1.5 },
  place: { ...Type.caption, fontSize: 11, fontWeight: '800' },
});
