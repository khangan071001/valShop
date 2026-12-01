import { Image } from 'expo-image';
import { useMemo } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { LoginGate } from '@/components/LoginGate';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { translate, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { QUEUE_LABEL, useRecentMatches, type MatchSummary } from '@/services/matches';

const RESULT_STYLE = {
  win: { label: 'THẮNG', color: '#4CD3A1' },
  loss: { label: 'THUA', color: '#FF4655' },
  draw: { label: 'HÒA', color: '#8B978F' },
} as const;

function timeAgo(ms: number) {
  const diff = Date.now() - ms;
  const h = Math.floor(diff / 3_600_000);
  if (h < 1) return translate('{n} phút trước', { n: Math.max(1, Math.floor(diff / 60_000)) });
  if (h < 24) return translate('{n} giờ trước', { n: h });
  return translate('{n} ngày trước', { n: Math.floor(h / 24) });
}

function MatchRow({ match }: { match: MatchSummary }) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const map = index?.mapsByUrl[match.mapUrl];
  const agent = index?.agents[match.agentId.toLowerCase()] ?? index?.agents[match.agentId];
  const result = match.result ? RESULT_STYLE[match.result] : null;
  const kd = match.deaths ? (match.kills / match.deaths).toFixed(2) : match.kills.toFixed(2);
  const acs = match.rounds ? Math.round(match.score / match.rounds) : 0;

  return (
    <View style={[styles.row, { borderLeftColor: result?.color ?? Colors.border }]}>
      {map?.listViewIcon ? (
        <Image source={map.listViewIcon} style={StyleSheet.absoluteFill} contentFit="cover" />
      ) : null}
      <View style={styles.overlay} />
      <View style={styles.rowContent}>
        {agent?.displayIconSmall ? (
          <Image source={agent.displayIconSmall} style={styles.agent} />
        ) : (
          <View style={styles.agent} />
        )}
        <View style={styles.info}>
          <Text style={styles.map}>{map?.displayName ?? t('Bản đồ')}</Text>
          <Text style={styles.meta}>
            {t(QUEUE_LABEL[match.queueId] ?? match.queueId)} · {timeAgo(match.startedAt)}
          </Text>
          <Text style={styles.kda}>
            {match.kills} / {match.deaths} / {match.assists}
            <Text style={styles.meta}>
              {'  '}K/D {kd} · ACS {acs}
            </Text>
          </Text>
        </View>
        <View style={styles.resultBox}>
          {result ? <Text style={[styles.result, { color: result.color }]}>{t(result.label)}</Text> : null}
          {match.teamRounds !== null ? (
            <Text style={styles.score}>
              {match.teamRounds} - {match.enemyRounds}
            </Text>
          ) : null}
          <Text style={[styles.place, match.placement === 1 && { color: '#FAD663' }]}>
            {match.placement === 1 ? 'MVP' : `#${match.placement}/${match.playerCount}`}
          </Text>
        </View>
      </View>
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

  if (history.isPending) return <ActivityIndicator color={Colors.accent} size="large" style={styles.loader} />;
  if (history.isError) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{describeRiotError(history.error)}</Text>
        <Pressable onPress={() => history.refetch()}>
          <Text style={styles.link}>{t('Thử lại')}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <FlatList
      data={matches}
      keyExtractor={(m) => m.matchId}
      renderItem={({ item }) => <MatchRow match={item} />}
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
          <View style={styles.summary}>
            <Stat label={t('Trận')} value={String(summary.count)} />
            <Stat label={t('Tỉ lệ thắng')} value={summary.winRate === null ? '—' : `${summary.winRate}%`} />
            <Stat label="K/D" value={summary.kd} />
          </View>
        ) : undefined
      }
      ListFooterComponent={loadingDetails ? <ActivityIndicator color={Colors.accent} style={styles.footer} /> : undefined}
      ListEmptyComponent={
        loadingDetails ? undefined : <Text style={styles.empty}>{t('Chưa có trận nào gần đây.')}</Text>
      }
    />
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.meta}>{label}</Text>
    </View>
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
  loader: { marginTop: Spacing.xxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, padding: Spacing.xxl },
  error: { color: Colors.accent, textAlign: 'center' },
  link: { color: Colors.text, fontWeight: '700', textDecorationLine: 'underline' },
  list: { padding: Spacing.lg, gap: Spacing.sm, paddingBottom: Spacing.xxl * 2 },
  empty: { color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.xxl },
  footer: { marginVertical: Spacing.lg },
  summary: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    alignItems: 'center',
  },
  statValue: { color: Colors.text, fontSize: 20, fontWeight: '900' },
  row: {
    height: 84,
    borderRadius: Radius.md,
    overflow: 'hidden',
    borderLeftWidth: 4,
    backgroundColor: Colors.surface,
  },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#0F1923CC' },
  rowContent: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: Spacing.md, gap: Spacing.md },
  agent: { width: 48, height: 48, borderRadius: Radius.sm, backgroundColor: Colors.surfaceAlt },
  info: { flex: 1, gap: 2 },
  map: { color: Colors.text, fontSize: 16, fontWeight: '900', textTransform: 'uppercase' },
  meta: { color: Colors.textMuted, fontSize: 12, fontWeight: '500' },
  kda: { color: Colors.text, fontSize: 14, fontWeight: '800' },
  resultBox: { alignItems: 'flex-end', gap: 2 },
  result: { fontSize: 15, fontWeight: '900', letterSpacing: 1 },
  score: { color: Colors.text, fontSize: 14, fontWeight: '800' },
  place: { color: Colors.textMuted, fontSize: 11, fontWeight: '800' },
});
