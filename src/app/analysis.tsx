import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { DeepAnalysis, SeasonRRCard } from '@/components/DeepAnalysis';
import { LoginGate } from '@/components/LoginGate';
import { ProUpsell } from '@/components/ProUpsell';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState } from '@/components/ui/StateView';
import { StatTile } from '@/components/ui/StatTile';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { QUEUE_LABEL, useRecentMatches, type MatchSummary } from '@/services/matches';
import { useProStore } from '@/services/pro';

interface Group {
  key: string;
  name: string;
  image: string | null;
  games: number;
  wins: number;
  decided: number;
  kills: number;
  deaths: number;
  score: number;
  rounds: number;
}

function aggregate(matches: MatchSummary[], keyOf: (m: MatchSummary) => string) {
  const map = new Map<string, Omit<Group, 'name' | 'image'>>();
  for (const m of matches) {
    const key = keyOf(m);
    const g = map.get(key) ?? { key, games: 0, wins: 0, decided: 0, kills: 0, deaths: 0, score: 0, rounds: 0 };
    g.games++;
    if (m.result === 'win' || m.result === 'loss') g.decided++;
    if (m.result === 'win') g.wins++;
    g.kills += m.kills;
    g.deaths += m.deaths;
    g.score += m.score;
    g.rounds += m.rounds;
    map.set(key, g);
  }
  return [...map.values()];
}

const kdOf = (g: { kills: number; deaths: number }) => (g.deaths ? g.kills / g.deaths : g.kills);
const acsOf = (g: { score: number; rounds: number }) => (g.rounds ? Math.round(g.score / g.rounds) : 0);
const winRateOf = (g: { wins: number; decided: number }) => (g.decided ? Math.round((g.wins / g.decided) * 100) : null);

function kdColor(kd: number) {
  if (kd >= 1.2) return Colors.win;
  if (kd < 0.8) return Colors.loss;
  return Colors.text;
}

/** One stats row per map / agent. */
function GroupRow({ g }: { g: Group }) {
  const t = useT();
  const wr = winRateOf(g);
  const kd = kdOf(g);
  return (
    <View style={styles.row}>
      {g.image ? (
        <Image source={g.image} style={styles.rowImage} contentFit="cover" cachePolicy="memory-disk" />
      ) : (
        <View style={styles.rowImage} />
      )}
      <View style={styles.rowName}>
        <Text style={styles.name} numberOfLines={1}>
          {g.name}
        </Text>
        <Text style={styles.sub}>{t('{n} trận', { n: g.games })}</Text>
      </View>
      <Text style={[styles.num, { color: wr === null ? Colors.textMuted : wr >= 50 ? Colors.win : Colors.loss }]}>
        {wr === null ? '—' : `${wr}%`}
      </Text>
      <Text style={[styles.num, { color: kdColor(kd) }]}>{kd.toFixed(2)}</Text>
      <Text style={styles.num}>{acsOf(g)}</Text>
    </View>
  );
}

function TableHead({ label }: { label: string }) {
  const t = useT();
  return (
    <View style={styles.head}>
      <Text style={[styles.th, styles.headName]}>{label}</Text>
      <Text style={[styles.th, styles.num]}>{t('Thắng')}</Text>
      <Text style={[styles.th, styles.num]}>K/D</Text>
      <Text style={[styles.th, styles.num]}>ACS</Text>
    </View>
  );
}

function AnalysisContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const { history, matches, loadingDetails } = useRecentMatches();
  const [queue, setQueue] = useState<string | null>(null);

  const queues = useMemo(() => [...new Set(matches.map((m) => m.queueId))], [matches]);
  const filtered = useMemo(() => (queue === null ? matches : matches.filter((m) => m.queueId === queue)), [matches, queue]);
  const filteredIds = useMemo(() => filtered.map((m) => m.matchId), [filtered]);

  const view = useMemo(() => {
    if (filtered.length === 0) return null;
    const all = aggregate(filtered, () => 'all')[0]!;
    // Trend: last 5 matches compared with the earlier ones (needs at least 6 matches).
    const recent = filtered.slice(0, 5);
    const older = filtered.slice(5);
    const trend =
      older.length > 0
        ? acsOf(aggregate(recent, () => 'r')[0]!) - acsOf(aggregate(older, () => 'o')[0]!)
        : null;

    const maps = aggregate(filtered, (m) => m.mapUrl)
      .map((g) => {
        const map = index?.mapsByUrl[g.key];
        return { ...g, name: map?.displayName ?? t('Bản đồ'), image: map?.listViewIcon ?? null };
      })
      .sort((a, b) => b.games - a.games || kdOf(b) - kdOf(a));
    const agents = aggregate(filtered, (m) => m.agentId.toLowerCase())
      .map((g) => {
        const agent = index?.agents[g.key];
        return { ...g, name: agent?.displayName ?? '?', image: agent?.displayIconSmall ?? null };
      })
      .sort((a, b) => b.games - a.games || kdOf(b) - kdOf(a));

    // Best map/agent: only consider groups with at least 2 matches to avoid conclusions from 1 lucky match.
    const best = (list: Group[]) =>
      [...list].filter((g) => g.games >= 2).sort((a, b) => acsOf(b) - acsOf(a))[0] ?? null;

    return { all, trend, maps, agents, bestMap: best(maps), bestAgent: best(agents) };
  }, [filtered, index, t]);

  if (history.isPending || (loadingDetails && matches.length === 0)) {
    return (
      <View style={styles.content}>
        <Skeleton height={90} />
        <Skeleton height={260} />
      </View>
    );
  }
  if (!view) {
    return (
      <View style={styles.center}>
        <EmptyState icon="⌖" title={t('CHƯA CÓ TRẬN')} body={t('Chơi vài trận để xem phân tích.')} />
      </View>
    );
  }

  const wr = winRateOf(view.all);
  const kd = kdOf(view.all);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={styles.caption}>
        {t('Dựa trên {n} trận gần nhất đã tải trong Lịch sử đấu.', { n: filtered.length })}
      </Text>

      {queues.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {[null, ...queues].map((q) => (
            <Pressable
              key={q ?? 'all'}
              onPress={() => setQueue(q)}
              style={[styles.chip, queue === q && styles.chipActive]}>
              <Text style={[styles.chipText, queue === q && styles.chipTextActive]}>
                {q === null ? t('Tất cả') : t(QUEUE_LABEL[q] ?? q)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View style={styles.tiles}>
        <StatTile
          label={t('Tỉ lệ thắng')}
          value={wr === null ? '—' : `${wr}%`}
          color={wr === null ? undefined : wr >= 50 ? Colors.win : Colors.loss}
        />
        <StatTile label="K/D" value={kd.toFixed(2)} color={kdColor(kd)} />
        <StatTile
          label={t('ACS TB')}
          value={String(acsOf(view.all))}
          hint={
            view.trend === null
              ? undefined
              : view.trend >= 0
                ? t('▲ {n} so với trước', { n: view.trend })
                : t('▼ {n} so với trước', { n: -view.trend })
          }
          color={view.trend === null ? undefined : view.trend >= 0 ? Colors.win : Colors.loss}
        />
      </View>

      {(view.bestMap || view.bestAgent) && (
        <View style={styles.card}>
          <SectionHeader label={t('ĐIỂM MẠNH')} />
          {view.bestMap && (
            <Text style={styles.insight}>
              {t('Map tốt nhất: {name} — ACS {acs} trong {n} trận', {
                name: view.bestMap.name,
                acs: acsOf(view.bestMap),
                n: view.bestMap.games,
              })}
            </Text>
          )}
          {view.bestAgent && (
            <Text style={styles.insight}>
              {t('Đặc vụ tốt nhất: {name} — ACS {acs} trong {n} trận', {
                name: view.bestAgent.name,
                acs: acsOf(view.bestAgent),
                n: view.bestAgent.games,
              })}
            </Text>
          )}
        </View>
      )}

      <View style={styles.card}>
        <SectionHeader label={t('THEO BẢN ĐỒ')} />
        <TableHead label={t('Bản đồ')} />
        {view.maps.map((g) => (
          <GroupRow key={g.key} g={g} />
        ))}
      </View>

      <View style={styles.card}>
        <SectionHeader label={t('THEO ĐẶC VỤ')} />
        <TableHead label={t('Đặc vụ')} />
        {view.agents.map((g) => (
          <GroupRow key={g.key} g={g} />
        ))}
      </View>

      <DeepAnalysis matchIds={filteredIds} />
      <SeasonRRCard />
    </ScrollView>
  );
}

export default function AnalysisScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  return (
    <LoginGate title={t('Phân tích')}>
      {isPro ? (
        <AnalysisContent />
      ) : (
        <View style={styles.center}>
          <ProUpsell
            title={t('Phân tích theo map & đặc vụ')}
            body={t('Tỉ lệ thắng, K/D, ACS theo từng bản đồ và đặc vụ, xu hướng phong độ, điểm mạnh của bạn — có trong gói Pro.')}
          />
        </View>
      )}
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  caption: { ...Type.caption },
  chips: { gap: Spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
  chipTextActive: { color: Colors.accent },
  tiles: { flexDirection: 'row', gap: Spacing.sm },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  insight: { ...Type.body, fontSize: 14 },
  head: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.xs },
  th: { color: Colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  headName: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 4, paddingHorizontal: Spacing.xs },
  rowImage: { width: 44, height: 30, borderRadius: 4, backgroundColor: Colors.surfaceAlt },
  rowName: { flex: 1, gap: 1 },
  name: { color: Colors.text, fontSize: 14, fontWeight: '800' },
  sub: { ...Type.caption, fontSize: 11 },
  num: { width: 52, textAlign: 'right', color: Colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
});
