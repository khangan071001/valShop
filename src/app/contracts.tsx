import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useMemo } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { riotEndpoints, riotQueryKeys } from '@/api/riotEndpoints';
import { BattlePassCalculator } from '@/components/BattlePassCalculator';
import { CountdownTimer } from '@/components/CountdownTimer';
import { LoginGate } from '@/components/LoginGate';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { translate, useLanguageStore, useLocale, useT, type Lang } from '@/i18n';
import { getCurrentActUuid, useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { getBattlePassSnapshot } from '@/services/battlePass';
import { useProStore } from '@/services/pro';
import { buildBattlePassWidgetProps, updateBattlePassWidget } from '@/services/widgetSync';
import { formatRiotId, useAuthStore } from '@/store/useAuthStore';
import type { ContractsResponse } from '@/types/riot';
import type { ContractDefinition } from '@/types/valorant';
import { AssetLoadError, useAssetLoadFailed } from '@/components/AssetLoadError';

const MISSION_GROUP: Record<string, string> = {
  'EAresMissionType::Daily': 'NHIỆM VỤ NGÀY',
  'EAresMissionType::Weekly': 'NHIỆM VỤ TUẦN',
};

interface ContractView {
  def: ContractDefinition;
  level: number;
  maxLevel: number;
  progress: number;
  needed: number;
  totalXp: number;
}

function buildContract(
  def: ContractDefinition | undefined,
  data: ContractsResponse,
): ContractView | null {
  if (!def) return null;
  const entry = data.Contracts.find((c) => c.ContractDefinitionID === def.uuid);
  const level = entry?.ProgressionLevelReached ?? 0;
  return {
    def,
    level,
    maxLevel: def.levelXp.length,
    progress: entry?.ProgressionTowardsNextLevel ?? 0,
    needed: def.levelXp[level] ?? 0,
    totalXp: entry?.ContractProgression.TotalProgressionEarned ?? 0,
  };
}

function buildMissions(index: AssetIndex, data: ContractsResponse, lang: Lang) {
  const groups = new Map<string, { id: string; title: string; xp: number; progress: number; goal: number; done: boolean; expires: number }[]>();
  for (const m of data.Missions) {
    const def = index.missions[m.ID];
    const type = def?.type ?? '';
    const label = MISSION_GROUP[type];
    if (!label) continue;
    const goal = Math.max(1, def?.progressToComplete ?? 1);
    const progress = Math.min(goal, Math.max(0, ...Object.values(m.Objectives ?? {})));
    const list = groups.get(label) ?? [];
    list.push({
      id: m.ID,
      title: def?.title ?? translate('Nhiệm vụ', undefined, lang),
      xp: def?.xpGrant ?? 0,
      progress: m.Complete ? goal : progress,
      goal,
      done: m.Complete,
      expires: Date.parse(m.ExpirationTime),
    });
    groups.set(label, list);
  }
  return [...groups.entries()];
}

function ProgressBar({ value, color = Colors.accent }: { value: number; color?: string }) {
  return (
    <View style={styles.bar}>
      <View style={[styles.fill, { width: `${Math.min(100, Math.max(0, value * 100))}%`, backgroundColor: color }]} />
    </View>
  );
}

function ContractCard({ title, view }: { title: string; view: ContractView }) {
  const t = useT();
  const locale = useLocale();
  const done = view.level >= view.maxLevel;
  return (
    <View style={styles.card}>
      <Text style={styles.section}>{title}</Text>
      <View style={styles.contractHeader}>
        {view.def.displayIcon ? <Image source={view.def.displayIcon} style={styles.icon} contentFit="contain" /> : null}
        <View style={styles.flex}>
          <Text style={styles.contractName}>{view.def.displayName}</Text>
          <Text style={styles.muted}>
            {t('Cấp {level}/{max} · tổng {xp} XP', {
              level: Math.min(view.level, view.maxLevel),
              max: view.maxLevel,
              xp: view.totalXp.toLocaleString(locale),
            })}
          </Text>
        </View>
      </View>
      <ProgressBar value={view.maxLevel ? view.level / view.maxLevel : 0} />
      {!done && view.needed > 0 && (
        <>
          <Text style={styles.muted}>
            {t('Lên cấp {level}: {progress} / {needed} XP', {
              level: view.level + 1,
              progress: view.progress.toLocaleString(locale),
              needed: view.needed.toLocaleString(locale),
            })}
          </Text>
          <ProgressBar value={view.progress / view.needed} color={Colors.owned} />
        </>
      )}
      {done && (
        <Text style={[styles.muted, { color: Colors.owned }]}>
          {view.level > view.maxLevel
            ? t('✓ Đã hoàn thành · thêm {n} cấp phần thưởng sau cấp {max}', { n: view.level - view.maxLevel, max: view.maxLevel })
            : t('✓ Đã hoàn thành')}
        </Text>
      )}
    </View>
  );
}

function ContractsContent() {
  const t = useT();
  const locale = useLocale();
  const { data: index } = useAssetIndex();
  const assetsFailed = useAssetLoadFailed();
  const puuid = useAuthStore((s) => s.puuid);
  const shard = useAuthStore((s) => s.shard);
  const query = useQuery({
    queryKey: riotQueryKeys.contracts(puuid, shard),
    queryFn: () => riotEndpoints.getContracts(puuid),
    staleTime: 2 * 60 * 1000,
  });
  const account = useAuthStore((s) => (s.activePuuid ? s.accounts[s.activePuuid] : undefined));
  const isPro = useProStore((s) => s.isPro);

  // Battle Pass widget (Android): whenever this screen gets new data, redraw the widget right away.
  useEffect(() => {
    if (!index || !query.data || !account) return;
    updateBattlePassWidget(
      buildBattlePassWidgetProps(getBattlePassSnapshot(index, query.data), formatRiotId(account), !isPro),
    );
  }, [index, query.data, account, isPro, t]);

  const lang = useLanguageStore((s) => s.lang);
  const view = useMemo(() => {
    if (!index || !query.data) return null;
    const actUuid = getCurrentActUuid(undefined, index);
    const seasonDef = Object.values(index.contracts).find(
      (c) => c.relationType === 'Season' && c.relationUuid === actUuid,
    );
    const special = query.data.ActiveSpecialContract ? index.contracts[query.data.ActiveSpecialContract] : undefined;
    const missions = buildMissions(index, query.data, lang);
    const weekly = missions.find(([label]) => label === 'NHIỆM VỤ TUẦN')?.[1] ?? [];
    const act = index.seasons.find((s) => s.uuid === actUuid);
    return {
      actEndsAt: act ? Date.parse(act.endTime) : null,
      pendingWeeklyXp: weekly.filter((m) => !m.done).reduce((s, m) => s + m.xp, 0),
      battlePass: buildContract(seasonDef, query.data),
      special: special && special.uuid !== seasonDef?.uuid ? buildContract(special, query.data) : null,
      missions,
      weeklyRefill: query.data.MissionMetadata?.WeeklyRefillTime
        ? Date.parse(query.data.MissionMetadata.WeeklyRefillTime)
        : null,
    };
  }, [index, query.data, lang]);

  if (!index && assetsFailed) return <AssetLoadError />;
  if (query.isPending || !index) return <ActivityIndicator color={Colors.accent} size="large" style={styles.loader} />;
  if (query.isError && !query.data) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{describeRiotError(query.error)}</Text>
        <Pressable onPress={() => query.refetch()}>
          <Text style={styles.link}>{t('Thử lại')}</Text>
        </Pressable>
      </View>
    );
  }
  if (!view) return null;

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={query.isRefetching}
          onRefresh={() => {
            query.refetch();
          }}
          tintColor={Colors.accent}
        />
      }>
      {view.battlePass ? (
        <>
          <ContractCard title="BATTLE PASS" view={view.battlePass} />
          <BattlePassCalculator
            levelXp={view.battlePass.def.levelXp}
            level={view.battlePass.level}
            progress={view.battlePass.progress}
            endsAt={view.actEndsAt}
            pendingWeeklyXp={view.pendingWeeklyXp}
          />
        </>
      ) : (
        <Text style={styles.muted}>{t('Không tìm thấy Battle Pass của Act hiện tại.')}</Text>
      )}
      {view.special && <ContractCard title={t('HỢP ĐỒNG ĐANG KÍCH HOẠT')} view={view.special} />}

      {view.missions.map(([label, list]) => (
        <View key={label} style={styles.card}>
          <View style={styles.missionHeader}>
            <Text style={styles.section}>{t(label)}</Text>
            {label === 'NHIỆM VỤ TUẦN' && view.weeklyRefill ? (
              <View style={styles.refill}>
                <Text style={styles.muted}>{t('Làm mới sau')} </Text>
                <CountdownTimer endAt={view.weeklyRefill} style={styles.timer} />
              </View>
            ) : null}
          </View>
          {list.map((m) => (
            <View key={m.id} style={styles.mission}>
              <View style={styles.missionTop}>
                <Text style={[styles.missionTitle, m.done && styles.missionDone]} numberOfLines={2}>
                  {m.done ? '✓ ' : ''}
                  {m.title}
                </Text>
                {m.xp > 0 && <Text style={styles.xp}>+{m.xp.toLocaleString(locale)} XP</Text>}
              </View>
              <ProgressBar value={m.progress / m.goal} color={m.done ? Colors.owned : Colors.accent} />
              <Text style={styles.muted}>
                {m.progress.toLocaleString(locale)} / {m.goal.toLocaleString(locale)}
              </Text>
            </View>
          ))}
        </View>
      ))}
    </ScrollView>
  );
}

export default function ContractsScreen() {
  return (
    <LoginGate title="Battle Pass">
      <ContractsContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  loader: { marginTop: Spacing.xxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.md, padding: Spacing.xxl },
  error: { color: Colors.accent, textAlign: 'center' },
  link: { color: Colors.text, fontWeight: '700', textDecorationLine: 'underline' },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  section: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  muted: { color: Colors.textMuted, fontSize: 12 },
  contractHeader: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  icon: { width: 44, height: 44 },
  contractName: { color: Colors.text, fontSize: 17, fontWeight: '900' },
  bar: { height: 6, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, overflow: 'hidden' },
  fill: { height: '100%' },
  missionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  refill: { flexDirection: 'row', alignItems: 'center' },
  timer: { fontSize: 12, color: Colors.accent },
  mission: { gap: 4, paddingVertical: Spacing.xs },
  missionTop: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm },
  missionTitle: { flex: 1, color: Colors.text, fontWeight: '700', fontSize: 13 },
  missionDone: { color: Colors.textMuted, textDecorationLine: 'line-through' },
  xp: { color: Colors.owned, fontWeight: '800', fontSize: 12 },
});
