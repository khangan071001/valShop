import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { LoginGate } from '@/components/LoginGate';
import { ProUpsell } from '@/components/ProUpsell';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState } from '@/components/ui/StateView';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { describeRiotError } from '@/api/riotClient';
import { useAppearanceStats, type AppearanceStats } from '@/services/appearanceStats';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { shopDateKey } from '@/services/shopHistory';
import { useThemeNames } from '@/services/themes';
import type { IndexedSkin } from '@/types/valorant';
import { AssetLoadError, useAssetLoadFailed } from '@/components/AssetLoadError';

interface ThemeSkin {
  levelUuid: string;
  skin: IndexedSkin;
  owned: boolean;
}

interface ThemeSet {
  uuid: string;
  name: string;
  skins: ThemeSkin[];
  owned: number;
  /** Most common tier color in the set (to tint the progress bar). */
  color: string;
}

type Filter = 'progress' | 'done' | 'all';
const FILTERS: [Filter, string][] = [
  ['progress', 'Đang sưu tầm'],
  ['done', 'Hoàn thành'],
  ['all', 'Tất cả'],
];
const DAY_MS = 86_400_000;

const ThemeRow = memo(function ThemeRow({
  set,
  expanded,
  onToggle,
  stats,
  today,
}: {
  set: ThemeSet;
  expanded: boolean;
  onToggle: (uuid: string) => void;
  stats: AppearanceStats;
  today: string;
}) {
  const t = useT();
  const done = set.owned === set.skins.length;
  const missing = set.skins.filter((s) => !s.owned);

  const lastSeen = (levelUuid: string) => {
    const s = stats.bySkin.get(levelUuid);
    if (!s) return t('chưa thấy trong shop');
    const days = Math.round((Date.parse(today) - Date.parse(s.last)) / DAY_MS);
    return days <= 0 ? t('đang bán hôm nay!') : t('lần cuối {n} ngày trước', { n: days });
  };

  return (
    <Pressable onPress={() => onToggle(set.uuid)} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.rowHead}>
        <Text style={styles.name} numberOfLines={1}>
          {done ? '✓ ' : ''}
          {set.name}
        </Text>
        <Text style={[styles.count, done && styles.countDone]}>
          {set.owned}/{set.skins.length}
        </Text>
      </View>
      <View style={styles.bar}>
        <View
          style={[
            styles.fill,
            { width: `${(set.owned / set.skins.length) * 100}%`, backgroundColor: done ? Colors.win : set.color },
          ]}
        />
      </View>
      <View style={styles.thumbs}>
        {set.skins.slice(0, 6).map((s) => (
          <Image
            key={s.levelUuid}
            source={s.skin.levels[0]?.displayIcon ?? s.skin.displayIcon ?? undefined}
            style={[styles.thumb, !s.owned && styles.thumbMissing]}
            contentFit="contain"
            cachePolicy="memory-disk"
            recyclingKey={s.levelUuid}
          />
        ))}
      </View>
      {expanded && missing.length > 0 && (
        <View style={styles.missing}>
          <Text style={styles.missingLabel}>{t('CÒN THIẾU')}</Text>
          {missing.map((s) => (
            <Pressable
              key={s.levelUuid}
              onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: s.levelUuid } })}
              style={({ pressed }) => [styles.missingRow, pressed && styles.pressed]}>
              <Text style={styles.missingName} numberOfLines={1}>
                {s.skin.displayName}
              </Text>
              <Text style={styles.missingSeen}>{lastSeen(s.levelUuid)}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </Pressable>
  );
});

function CollectionsContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const assetsFailed = useAssetLoadFailed();
  const owned = useOwnedItems();
  const themes = useThemeNames();
  const stats = useAppearanceStats();
  const [filter, setFilter] = useState<Filter>('progress');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const today = shopDateKey();

  const sets = useMemo<ThemeSet[]>(() => {
    if (!index || !owned.ready || !themes.data) return [];
    const groups = new Map<string, ThemeSkin[]>();
    for (const [levelUuid, skin] of Object.entries(index.skinsByLevel)) {
      // Paid skins only (with a tier) — exclude default / Battle Pass / contract skins.
      if (!skin.contentTierUuid || !skin.themeUuid) continue;
      const list = groups.get(skin.themeUuid) ?? [];
      list.push({ levelUuid, skin, owned: owned.ownedLevels.has(levelUuid) });
      groups.set(skin.themeUuid, list);
    }
    const out: ThemeSet[] = [];
    for (const [uuid, skins] of groups) {
      const name = themes.data[uuid];
      if (!name || skins.length < 2) continue;
      skins.sort((a, b) => Number(b.owned) - Number(a.owned) || a.skin.displayName.localeCompare(b.skin.displayName));
      const tierCount = new Map<string, number>();
      for (const s of skins) tierCount.set(s.skin.contentTierUuid!, (tierCount.get(s.skin.contentTierUuid!) ?? 0) + 1);
      const topTier = [...tierCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      out.push({
        uuid,
        name,
        skins,
        owned: skins.filter((s) => s.owned).length,
        color: getTierMeta(topTier)?.color ?? Colors.accent,
      });
    }
    // Closest to completion first.
    return out.sort((a, b) => b.owned / b.skins.length - a.owned / a.skins.length || b.owned - a.owned || a.name.localeCompare(b.name));
  }, [index, owned.ready, owned.ownedLevels, themes.data]);

  const summary = useMemo(
    () => ({
      done: sets.filter((s) => s.owned === s.skins.length).length,
      progress: sets.filter((s) => s.owned > 0 && s.owned < s.skins.length).length,
    }),
    [sets],
  );

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sets.filter((s) => {
      if (q && !s.name.toLowerCase().includes(q)) return false;
      if (filter === 'done') return s.owned === s.skins.length;
      if (filter === 'progress') return s.owned > 0 && s.owned < s.skins.length;
      return true;
    });
  }, [sets, filter, query]);

  const toggle = useCallback((uuid: string) => setExpanded((cur) => (cur === uuid ? null : uuid)), []);

  const renderItem = useCallback(
    ({ item }: { item: ThemeSet }) => (
      <ThemeRow set={item} expanded={expanded === item.uuid} onToggle={toggle} stats={stats} today={today} />
    ),
    [expanded, toggle, stats, today],
  );

  if (themes.isError && !themes.data) {
    return (
      <View style={styles.center}>
        <ErrorState message={describeRiotError(themes.error)} onRetry={() => themes.refetch()} />
      </View>
    );
  }
  // Couldn't load owned skins (offline, 429, session expired) and no cache → show an error, don't spin forever.
  if (owned.isError && !owned.data) {
    return (
      <View style={styles.center}>
        <ErrorState message={describeRiotError(owned.error)} onRetry={() => owned.refetch()} />
      </View>
    );
  }

  if (!index && assetsFailed) return <AssetLoadError />;
  if (sets.length === 0) {
    return (
      <View style={styles.content}>
        <Skeleton height={60} />
        <Skeleton height={120} />
        <Skeleton height={120} />
      </View>
    );
  }

  return (
    <FlashList
      data={visible}
      keyExtractor={(s) => s.uuid}
      renderItem={renderItem}
      extraData={expanded}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.summary}>
            {t('Hoàn thành {done} bộ · đang sưu tầm {progress} bộ', summary)}
          </Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('Tìm bộ (Prime, Reaver…)')}
            placeholderTextColor={Colors.textDim}
            style={styles.search}
          />
          <View style={styles.filters}>
            {FILTERS.map(([key, label]) => (
              <Pressable
                key={key}
                onPress={() => setFilter(key)}
                style={[styles.filter, filter === key && styles.filterActive]}>
                <Text style={[styles.filterText, filter === key && styles.filterTextActive]}>{t(label)}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>{t('Chạm một bộ để xem skin còn thiếu và lần cuối nó lên shop.')}</Text>
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>{t('Không có bộ nào phù hợp.')}</Text>}
    />
  );
}

export default function CollectionsScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  return (
    <LoginGate title={t('Bộ sưu tập theo chủ đề')}>
      {isPro ? (
        <CollectionsContent />
      ) : (
        <View style={styles.center}>
          <ProUpsell
            title={t('Bộ sưu tập theo chủ đề')}
            body={t('Xem bạn đã sưu tầm được bao nhiêu skin của từng bộ (Prime, Reaver, Glitchpop…), còn thiếu skin nào và lần cuối nó lên shop — có trong gói Pro.')}
          />
        </View>
      )}
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  list: { padding: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  header: { gap: Spacing.sm, marginBottom: Spacing.md },
  summary: { ...Type.subtitle, fontSize: 15 },
  search: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.text,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    fontSize: 14,
  },
  filters: { flexDirection: 'row', gap: Spacing.sm },
  filter: {
    flex: 1,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingVertical: 7,
  },
  filterActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  filterText: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  filterTextActive: { color: Colors.accent },
  hint: { ...Type.caption, fontSize: 11 },
  row: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  name: { ...Type.subtitle, fontSize: 15, flex: 1 },
  count: { ...Type.number, fontSize: 14, color: Colors.textMuted },
  countDone: { color: Colors.win },
  bar: { height: 6, borderRadius: 3, backgroundColor: Colors.surfaceAlt, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 3 },
  thumbs: { flexDirection: 'row', gap: Spacing.xs },
  thumb: { flex: 1, height: 28 },
  thumbMissing: { opacity: 0.25 },
  missing: { gap: 6, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm },
  missingLabel: { ...Type.label, fontSize: 10 },
  missingRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  missingName: { color: Colors.text, fontSize: 13, fontWeight: '600', flex: 1 },
  missingSeen: { ...Type.caption, fontSize: 11 },
  empty: { ...Type.caption, textAlign: 'center', marginTop: Spacing.xl },
  pressed: { opacity: 0.85 },
});
