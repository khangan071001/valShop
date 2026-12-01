import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { FlashList } from '@shopify/flash-list';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SkinCard } from '@/components/SkinCard';
import { CONTENT_TIER } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useWishlistStore } from '@/store/useWishlistStore';
import type { IndexedSkin } from '@/types/valorant';

interface Row {
  levelUuid: string;
  skin: IndexedSkin;
  searchText: string;
}

const CATEGORY_ORDER = ['Sidearm', 'SMG', 'Shotgun', 'Rifle', 'Sniper', 'Heavy', 'Melee'];
const TIERS = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);

type OwnedFilter = 'all' | 'owned' | 'missing';

/** Bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu. */
/** Một Collator dùng chung: nhanh hơn nhiều so với gọi localeCompare ~1.400×log lần trên Hermes/Android. */
const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

function normalize(text: string) {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

function Chip({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) {
  const tint = color ?? Colors.accent;
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && { backgroundColor: tint + '26', borderColor: tint }]}>
      <Text style={[styles.chipText, active && { color: tint }]}>{label}</Text>
    </Pressable>
  );
}

export default function ArsenalScreen() {
  const t = useT();
  const locale = useLocale();
  const { data: index, isLoading, isError, refetch, isFetching } = useAssetIndex();
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const { ready: ownedReady, ownedLevels } = useOwnedItems();
  const params = useLocalSearchParams<{ owned?: string }>();

  const [query, setQuery] = useState('');
  const [weaponUuid, setWeaponUuid] = useState<string | null>(null);
  const [tierUuid, setTierUuid] = useState<string | null>(null);
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [ownedFilter, setOwnedFilter] = useState<OwnedFilter>(params.owned === '1' ? 'owned' : 'all');
  const deferredQuery = useDeferredValue(query);

  // Mở từ Profile › Bộ sưu tập: /arsenal?owned=1 (cập nhật ngay khi param đổi, không cần effect).
  const [lastOwnedParam, setLastOwnedParam] = useState(params.owned);
  if (params.owned !== lastOwnedParam) {
    setLastOwnedParam(params.owned);
    if (params.owned === '1') setOwnedFilter('owned');
  }

  const weapons = useMemo(() => {
    if (!index) return [];
    return [...index.weapons].sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        collator.compare(a.displayName, b.displayName),
    );
  }, [index]);

  // Chỉ hiển thị skin có bậc hiếm (loại skin mặc định & "Skin Yêu Thích Ngẫu Nhiên").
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

  // Chỉ phụ thuộc Wishlist khi đang lọc theo Wishlist: bấm ♡ không làm lọc lại + vẽ lại cả danh sách.
  const wishlistFilter = wishlistOnly ? wishlist : null;

  const rows = useMemo(() => {
    const q = normalize(deferredQuery.trim());
    const wishSet = wishlistFilter ? new Set(wishlistFilter) : null;
    return allRows.filter(
      (r) =>
        (!weaponUuid || r.skin.weaponUuid === weaponUuid) &&
        (!tierUuid || r.skin.contentTierUuid === tierUuid) &&
        (!wishSet || wishSet.has(r.levelUuid)) &&
        (ownedFilter === 'all' || !ownedReady || ownedLevels.has(r.levelUuid) === (ownedFilter === 'owned')) &&
        (!q || r.searchText.includes(q)),
    );
  }, [allRows, deferredQuery, weaponUuid, tierUuid, wishlistFilter, ownedFilter, ownedReady, ownedLevels]);

  const ownedCount = useMemo(
    () => (ownedReady ? allRows.reduce((n, r) => n + (ownedLevels.has(r.levelUuid) ? 1 : 0), 0) : 0),
    [allRows, ownedReady, ownedLevels],
  );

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
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t('Tìm skin hoặc súng…')}
          placeholderTextColor={Colors.textDim}
          style={styles.search}
          autoCorrect={false}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          returnKeyType="search"
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            label={`♥ Wishlist (${wishlist.length})`}
            active={wishlistOnly}
            onPress={() => setWishlistOnly((v) => !v)}
          />
          {ownedReady && (
            <>
              <View style={styles.divider} />
              <Chip
                label={t('✓ Đã có')}
                color={Colors.owned}
                active={ownedFilter === 'owned'}
                onPress={() => setOwnedFilter(ownedFilter === 'owned' ? 'all' : 'owned')}
              />
              <Chip
                label={t('Chưa có')}
                active={ownedFilter === 'missing'}
                onPress={() => setOwnedFilter(ownedFilter === 'missing' ? 'all' : 'missing')}
              />
            </>
          )}
          <View style={styles.divider} />
          <Chip label={t('Mọi bậc')} active={tierUuid === null} onPress={() => setTierUuid(null)} />
          {TIERS.map((tier) => (
            <Chip
              key={tier.uuid}
              label={tier.name}
              color={tier.color}
              active={tierUuid === tier.uuid}
              onPress={() => setTierUuid(tierUuid === tier.uuid ? null : tier.uuid)}
            />
          ))}
        </ScrollView>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip label={t('Mọi súng')} active={weaponUuid === null} onPress={() => setWeaponUuid(null)} />
          {weapons.map((w) => (
            <Chip
              key={w.uuid}
              label={w.displayName}
              active={weaponUuid === w.uuid}
              onPress={() => setWeaponUuid(weaponUuid === w.uuid ? null : w.uuid)}
            />
          ))}
        </ScrollView>
      </View>

      {/* FlashList tái sử dụng view khi cuộn → mượt với ~1.400 skin, nhất là trên Android. */}
      <FlashList
        data={rows}
        keyExtractor={(item) => item.levelUuid}
        renderItem={renderItem}
        numColumns={2}
        contentContainerStyle={styles.list}
        keyboardDismissMode="on-drag"
        maintainVisibleContentPosition={{ disabled: true }}
        ListEmptyComponent={
          <Text style={[styles.stateText, styles.empty]}>
            {wishlistOnly && wishlist.length === 0
              ? t('Wishlist trống. Nhấn ♡ trên skin để thêm.')
              : t('Không tìm thấy skin phù hợp.')}
          </Text>
        }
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
  search: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.text,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    fontSize: 15,
  },
  chips: { gap: Spacing.sm, alignItems: 'center', paddingVertical: 2 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  chipText: { color: Colors.textMuted, fontSize: 13, fontWeight: '600' },
  divider: { width: 1, height: 20, backgroundColor: Colors.border },
  // FlashList không hỗ trợ gap → khoảng cách lưới tạo bằng padding của từng ô.
  list: { paddingHorizontal: Spacing.lg - Spacing.md / 2, paddingTop: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  cell: { flex: 1, paddingHorizontal: Spacing.md / 2, paddingBottom: Spacing.md },
  stateText: { color: Colors.textMuted, fontSize: 15, textAlign: 'center' },
  empty: { marginTop: Spacing.xxl },
  retry: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md },
  retryText: { color: Colors.white, fontWeight: '800', letterSpacing: 1 },
});
