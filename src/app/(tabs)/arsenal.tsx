import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { startTransition, useCallback, useDeferredValue, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  ArsenalFilterSheet,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  countActiveFilters,
  EMPTY_FILTERS,
  TIERS,
  weaponIconUrl,
  type ArsenalFilters,
} from '@/components/ArsenalFilterSheet';
import { SkinCard } from '@/components/SkinCard';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import type { IndexedSkin } from '@/types/valorant';

interface Row {
  levelUuid: string;
  skin: IndexedSkin;
  searchText: string;
}

/** One shared Collator: much faster than calling localeCompare ~1,400×log times on Hermes/Android. */
const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Strip Vietnamese diacritics for accent-insensitive search. */
function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/** Active filter chip — tap to remove. */
function ActivePill({
  label,
  color,
  icon,
  onRemove,
}: {
  label: string;
  color?: string;
  icon?: string;
  onRemove: () => void;
}) {
  const tint = color ?? Colors.accent;
  return (
    <Pressable
      onPress={onRemove}
      style={({ pressed }) => [styles.pill, { borderColor: tint, backgroundColor: tint + '22' }, pressed && styles.pressed]}>
      {icon ? <Image source={icon} style={styles.pillIcon} contentFit="contain" tintColor={tint} /> : null}
      <Text style={[styles.pillText, { color: tint }]}>{label}</Text>
      <Text style={[styles.pillX, { color: tint }]}>✕</Text>
    </Pressable>
  );
}

export default function ArsenalScreen() {
  const t = useT();
  const locale = useLocale();
  const { data: index, isLoading, isError, refetch, isFetching } = useAssetIndex();
  const { ready: ownedReady, ownedLevels } = useOwnedItems();
  const params = useLocalSearchParams<{ owned?: string; ts?: string }>();

  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<ArsenalFilters>(
    params.owned === '1' ? { ...EMPTY_FILTERS, owned: 'owned' } : EMPTY_FILTERS,
  );
  const [sheetOpen, setSheetOpen] = useState(false);
  const deferredQuery = useDeferredValue(query);

  // Opened from Profile › Collection: /arsenal?owned=1&ts=… — `ts` changes on every tap, so tapping again after clearing the filter
  // re-enables "Owned" (updated as soon as the param changes, no effect needed).
  const ownedRequest = params.owned === '1' ? (params.ts ?? '1') : undefined;
  const [lastOwnedRequest, setLastOwnedRequest] = useState(ownedRequest);
  if (ownedRequest !== lastOwnedRequest) {
    setLastOwnedRequest(ownedRequest);
    if (ownedRequest) setFilters((f) => ({ ...f, owned: 'owned' }));
  }

  const weapons = useMemo(() => {
    if (!index) return [];
    return [...index.weapons].sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        collator.compare(a.displayName, b.displayName),
    );
  }, [index]);

  // Only show skins with a rarity tier (excludes default skins & "Random Favorite Skin").
  const allRows = useMemo<Row[]>(() => {
    if (!index) return [];
    return Object.entries(index.skinsByLevel)
      .filter(([, skin]) => skin.contentTierUuid !== null)
      .map(([levelUuid, skin]) => ({
        levelUuid,
        skin,
        searchText: normalize(`${skin.displayName} ${skin.weaponName}`),
      }))
      .sort((a, b) => collator.compare(a.skin.displayName, b.skin.displayName));
  }, [index]);

  /** Shared filter function for the grid and for the counts in the filter sheet. */
  const makeMatcher = useCallback(
    (f: ArsenalFilters, query: string) => {
      const q = normalize(query.trim());
      const { owned, tierUuid, weapon } = f;
      return (r: Row) =>
        (!weapon ||
          (weapon.kind === 'weapon' ? r.skin.weaponUuid === weapon.uuid : r.skin.weaponCategory === weapon.category)) &&
        (!tierUuid || r.skin.contentTierUuid === tierUuid) &&
        (owned === 'all' || !ownedReady || ownedLevels.has(r.levelUuid) === (owned === 'owned')) &&
        (!q || r.searchText.includes(q));
    },
    [ownedReady, ownedLevels],
  );

  const rows = useMemo(() => {
    const matched = allRows.filter(makeMatcher(filters, deferredQuery));
    const filtering = countActiveFilters({ ...filters, owned: ownedReady ? filters.owned : 'all' }) > 0;
    if (!filtering) return matched;
    // While filtering: sort by value high → low. Riot removed the price list API (/store/v1/offers returns 404), so value
    // is derived from rarity tier (Ultra > Exclusive > Premium > Deluxe > Select); within the same tier, melee weapons
    // (twice the price of guns in the same tier) come first. Otherwise keep A→Z order.
    const rank = (r: Row) => (getTierMeta(r.skin.contentTierUuid)?.rank ?? -1) * 2 + (r.skin.weaponCategory === 'Melee' ? 1 : 0);
    return matched.sort((a, b) => rank(b) - rank(a));
  }, [allRows, makeMatcher, filters, deferredQuery, ownedReady]);

  const countResults = useCallback(
    (f: ArsenalFilters) => {
      const match = makeMatcher(f, deferredQuery);
      let n = 0;
      for (const r of allRows) if (match(r)) n++;
      return n;
    },
    [allRows, makeMatcher, deferredQuery],
  );

  // Apply filters at low priority: the sheet closes smoothly first, the grid updates right after.
  const applyFilters = useCallback((f: ArsenalFilters) => {
    // Sheet closed without changes → keep the old object, the grid doesn't have to refilter/redraw.
    startTransition(() =>
      setFilters((prev) =>
        prev.owned === f.owned &&
        prev.tierUuid === f.tierUuid &&
        JSON.stringify(prev.weapon) === JSON.stringify(f.weapon)
          ? prev
          : f,
      ),
    );
  }, []);

  const ownedCount = useMemo(
    () => (ownedReady ? allRows.reduce((n, r) => n + (ownedLevels.has(r.levelUuid) ? 1 : 0), 0) : 0),
    [allRows, ownedReady, ownedLevels],
  );

  // The "owned" filter only makes sense once ownership data is available.
  const effectiveOwned = ownedReady ? filters.owned : 'all';
  const activeCount = countActiveFilters({ ...filters, owned: effectiveOwned });
  const tierMeta = TIERS.find((x) => x.uuid === filters.tierUuid);
  const weapon = filters.weapon;
  const weaponLabel = !weapon
    ? null
    : weapon.kind === 'weapon'
      ? (weapons.find((w) => w.uuid === weapon.uuid)?.displayName ?? '?')
      : t(CATEGORY_LABEL[weapon.category] ?? weapon.category);

  const openSkin = useCallback((levelUuid: string) => {
    router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } });
  }, []);

  const renderItem = useCallback(
    ({ item }: { item: Row }) => (
      <View style={styles.cell}>
        <SkinCard
          skin={item.skin}
          skinLevelUuid={item.levelUuid}
          owned={ownedReady && ownedLevels.has(item.levelUuid)}
          onPress={() => openSkin(item.levelUuid)}
        />
      </View>
    ),
    [openSkin, ownedReady, ownedLevels],
  );

  if (!index) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]}>
        {isError && !isLoading ? (
          <>
            <Text style={styles.stateText}>{t('Không tải được dữ liệu. Kiểm tra kết nối mạng.')}</Text>
            <Pressable style={styles.retry} onPress={() => refetch()}>
              <Text style={styles.retryText}>{t('THỬ LẠI')}</Text>
            </Pressable>
          </>
        ) : (
          <>
            <ActivityIndicator color={Colors.accent} size="large" />
            <Text style={styles.stateText}>{t('Đang tải kho skin lần đầu…')}</Text>
          </>
        )}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>ARSENAL</Text>
          <Text style={styles.count}>
            {t('{n} skin', { n: rows.length.toLocaleString(locale) })}
            {ownedReady ? t(' · đã có {owned}/{total}', { owned: ownedCount, total: allRows.length }) : ''}
            {isFetching ? t(' · đang đồng bộ…') : ''}
          </Text>
        </View>

        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>⌕</Text>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={t('Tìm skin hoặc súng…')}
              placeholderTextColor={Colors.textDim}
              style={styles.searchInput}
              autoCorrect={false}
              autoCapitalize="none"
              returnKeyType="search"
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel={t('Xóa tìm kiếm')}>
                <Text style={styles.clear}>✕</Text>
              </Pressable>
            ) : null}
          </View>
          <Pressable
            onPress={() => setSheetOpen(true)}
            accessibilityLabel={t('Bộ lọc')}
            style={({ pressed }) => [
              styles.filterButton,
              activeCount > 0 && styles.filterButtonActive,
              pressed && styles.pressed,
            ]}>
            <Text style={[styles.filterIcon, activeCount > 0 && styles.filterTextActive]}>☰</Text>
            <Text style={[styles.filterText, activeCount > 0 && styles.filterTextActive]}>{t('Lọc')}</Text>
            {activeCount > 0 && (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{activeCount}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {activeCount > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pills}>
            {effectiveOwned !== 'all' && (
              <ActivePill
                label={effectiveOwned === 'owned' ? t('✓ Đã có') : t('Chưa có')}
                color={effectiveOwned === 'owned' ? Colors.owned : undefined}
                onRemove={() => setFilters((f) => ({ ...f, owned: 'all' }))}
              />
            )}
            {tierMeta && (
              <ActivePill
                label={tierMeta.name}
                color={tierMeta.color}
                onRemove={() => setFilters((f) => ({ ...f, tierUuid: null }))}
              />
            )}
            {weaponLabel && (
              <ActivePill
                label={weaponLabel}
                icon={weapon?.kind === 'weapon' ? weaponIconUrl(weapon.uuid) : undefined}
                onRemove={() => setFilters((f) => ({ ...f, weapon: null }))}
              />
            )}
            <Pressable onPress={() => setFilters(EMPTY_FILTERS)} hitSlop={8}>
              <Text style={styles.clearAll}>{t('Xóa hết')}</Text>
            </Pressable>
          </ScrollView>
        )}
      </View>

      {/* FlashList recycles views while scrolling → smooth with ~1,400 skins, especially on Android. */}
      <FlashList
        data={rows}
        keyExtractor={(item) => item.levelUuid}
        renderItem={renderItem}
        numColumns={2}
        contentContainerStyle={styles.list}
        keyboardDismissMode="on-drag"
        maintainVisibleContentPosition={{ disabled: true }}
        ListEmptyComponent={<Text style={[styles.stateText, styles.empty]}>{t('Không tìm thấy skin phù hợp.')}</Text>}
      />

      <ArsenalFilterSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        filters={filters}
        onChange={applyFilters}
        ownedAvailable={ownedReady}
        weapons={weapons}
        countResults={countResults}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.lg, padding: Spacing.xl },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { color: Colors.text, fontSize: 30, fontWeight: '900', letterSpacing: 2 },
  count: { color: Colors.textMuted, fontSize: 13 },
  searchRow: { flexDirection: 'row', gap: Spacing.sm },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  searchIcon: { color: Colors.textDim, fontSize: 20, marginTop: -2 },
  searchInput: { flex: 1, color: Colors.text, fontSize: 15, paddingVertical: Spacing.sm + 3 },
  clear: { color: Colors.textMuted, fontSize: 14, padding: 2 },
  filterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
  },
  filterButtonActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  filterIcon: { color: Colors.text, fontSize: 16 },
  filterText: { color: Colors.text, fontWeight: '800', fontSize: 14 },
  filterTextActive: { color: Colors.accent },
  badge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: { color: Colors.white, fontSize: 11, fontWeight: '900' },
  pills: { gap: Spacing.sm, alignItems: 'center', paddingVertical: 2 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 999,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.sm + 2,
    paddingVertical: 5,
  },
  pillText: { fontSize: 13, fontWeight: '700' },
  pillIcon: { width: 34, height: 12 },
  pillX: { fontSize: 11, fontWeight: '900' },
  clearAll: { color: Colors.textMuted, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline', marginLeft: 4 },
  pressed: { opacity: 0.7 },
  // FlashList doesn't support gap → grid spacing is made with each cell's padding.
  list: { paddingHorizontal: Spacing.lg - Spacing.md / 2, paddingTop: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  cell: { flex: 1, paddingHorizontal: Spacing.md / 2, paddingBottom: Spacing.md },
  stateText: { color: Colors.textMuted, fontSize: 15, textAlign: 'center' },
  empty: { marginTop: Spacing.xxl },
  retry: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md },
  retryText: { color: Colors.white, fontWeight: '800', letterSpacing: 1 },
});
