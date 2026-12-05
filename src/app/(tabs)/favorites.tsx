import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ProBadge } from '@/components/ProUpsell';
import { SkinCard } from '@/components/SkinCard';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppearanceStats, type AppearanceStat } from '@/services/appearanceStats';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { shopDateKey, useShopHistory, shopResetLocalTime } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';
import type { IndexedSkin } from '@/types/valorant';
import { AssetLoadError, useAssetLoadFailed } from '@/components/AssetLoadError';

interface FavoriteRow {
  levelUuid: string;
  skin: IndexedSkin;
  /** Most recent date (YYYY-MM-DD) the skin appeared in the active account's shop. */
  lastSeen: string | null;
  timesSeen: number;
}

const DAY_MS = 86_400_000;

type OwnedFilter = 'all' | 'owned' | 'missing';
const FILTERS: [OwnedFilter, string][] = [
  ['all', 'Tất cả'],
  ['owned', 'Đã sở hữu'],
  ['missing', 'Chưa sở hữu'],
];

/**
 * "Wishlist" tab: skins in the Wishlist (shared across all accounts), with the last time they appeared in the shop
 * (from saved history) and the active account's ownership status. No sign-in needed to view/edit the list.
 */
export default function FavoritesScreen() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const assetsFailed = useAssetLoadFailed();
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const notificationsEnabled = useWishlistStore((s) => s.notificationsEnabled);
  const puuid = useAuthStore((s) => s.puuid);
  const snapshots = useShopHistory(puuid);
  const { ready: ownedReady, ownedLevels } = useOwnedItems();
  const [filter, setFilter] = useState<OwnedFilter>('all');
  const isPro = useProStore((s) => s.isPro);
  const stats = useAppearanceStats();

  const rows = useMemo<FavoriteRow[]>(() => {
    if (!index) return [];
    const seen = new Map<string, { last: string; count: number }>();
    for (const snap of snapshots) {
      for (const offer of snap.offers) {
        const prev = seen.get(offer.levelUuid);
        seen.set(offer.levelUuid, {
          last: prev && prev.last > snap.date ? prev.last : snap.date,
          count: (prev?.count ?? 0) + 1,
        });
      }
    }
    // Most recently added to the Wishlist shown first.
    return [...wishlist]
      .reverse()
      .map((levelUuid) => {
        const skin = index.skinsByLevel[levelUuid];
        if (!skin) return null;
        const s = seen.get(levelUuid);
        return { levelUuid, skin, lastSeen: s?.last ?? null, timesSeen: s?.count ?? 0 };
      })
      .filter((r): r is FavoriteRow => r !== null);
  }, [index, wishlist, snapshots]);

  const summary = useMemo(() => {
    let hit = 0;
    let times = 0;
    for (const r of rows) {
      const s = stats.bySkin.get(r.levelUuid);
      if (!s) continue;
      hit++;
      times += s.daily + s.night;
    }
    return { hit, times };
  }, [rows, stats]);

  const counts = useMemo(() => {
    const owned = ownedReady ? rows.filter((r) => ownedLevels.has(r.levelUuid)).length : 0;
    return { all: rows.length, owned, missing: rows.length - owned };
  }, [rows, ownedReady, ownedLevels]);

  // No ownership data yet (not signed in) → always show everything.
  const activeFilter: OwnedFilter = ownedReady ? filter : 'all';
  const visible = useMemo(
    () =>
      activeFilter === 'all'
        ? rows
        : rows.filter((r) => ownedLevels.has(r.levelUuid) === (activeFilter === 'owned')),
    [rows, activeFilter, ownedLevels],
  );

  const today = shopDateKey();
  const seenLabel = useCallback(
    (row: FavoriteRow) => {
      if (!row.lastSeen) return t('Chưa thấy trong shop');
      const days = Math.round((Date.parse(today) - Date.parse(row.lastSeen)) / DAY_MS);
      return days <= 0
        ? t('Đang bán hôm nay!')
        : t('Lần cuối trong shop: {n} ngày trước', { n: days });
    },
    [t, today],
  );

  /** Pro: number of appearances (including Night Market, all accounts), average frequency. */
  const statLabel = useCallback(
    (stat: AppearanceStat | undefined) => {
      if (!stat) return t('Chưa ra lần nào trong {n} ngày đã lưu', { n: stats.trackedDays });
      const parts = [t('Đã ra {n} lần', { n: stat.daily + stat.night })];
      if (stat.night > 0) parts.push(t('{n} ở Chợ Đêm', { n: stat.night }));
      if (stat.everyDays) parts.push(t('~{n} ngày/lần', { n: stat.everyDays }));
      if (stat.accounts > 1) parts.push(t('{n} tài khoản', { n: stat.accounts }));
      return '📊 ' + parts.join(' · ');
    },
    [t, stats.trackedDays],
  );

  const renderItem = useCallback(
    ({ item }: { item: FavoriteRow }) => {
      const onSaleToday = item.lastSeen === today;
      return (
        <View style={styles.cell}>
          <SkinCard
            skin={item.skin}
            skinLevelUuid={item.levelUuid}
            owned={ownedReady && ownedLevels.has(item.levelUuid)}
            onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: item.levelUuid } })}
          />
          <Text style={[styles.seen, onSaleToday && styles.seenToday]} numberOfLines={2}>
            {seenLabel(item)}
          </Text>
          {isPro && stats.trackedDays > 0 && (
            <Text style={styles.stat} numberOfLines={2}>
              {statLabel(stats.bySkin.get(item.levelUuid))}
            </Text>
          )}
        </View>
      );
    },
    [ownedReady, ownedLevels, seenLabel, today, isPro, stats, statLabel],
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t('YÊU THÍCH')}</Text>
          <Text style={styles.count}>{t('{n} skin', { n: rows.length })}</Text>
        </View>
        {ownedReady && rows.length > 0 && (
          <View style={styles.filters}>
            {FILTERS.map(([key, label]) => {
              const active = activeFilter === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setFilter(key)}
                  style={({ pressed }) => [styles.filter, active && styles.filterActive, pressed && styles.pressed]}>
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {t(label)} · {counts[key]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {rows.length > 0 && stats.trackedDays > 0 && (
          <Pressable
            disabled={isPro}
            onPress={() => router.push('/pro')}
            style={({ pressed }) => [styles.summary, pressed && styles.pressed]}>
            {isPro ? (
              <Text style={styles.summaryText}>
                {t('📊 Trong {days} ngày đã lưu: {hit}/{total} skin yêu thích đã xuất hiện, tổng {times} lần.', {
                  days: stats.trackedDays,
                  hit: summary.hit,
                  total: rows.length,
                  times: summary.times,
                })}
              </Text>
            ) : (
              <>
                <Text style={[styles.summaryText, styles.flex]}>{t('📊 Thống kê số lần skin yêu thích xuất hiện')}</Text>
                <ProBadge />
              </>
            )}
          </Pressable>
        )}
        <Pressable
          style={({ pressed }) => [styles.notice, pressed && styles.pressed]}
          onPress={() => router.push('/settings')}>
          <Text style={styles.noticeText}>
            {notificationsEnabled
              ? t('🔔 Báo lúc {time} khi shop có các skin này', { time: shopResetLocalTime(5) })
              : t('🔕 Thông báo đang tắt — bấm để bật trong Cài đặt')}
          </Text>
        </Pressable>
      </View>

      <FlashList
        data={visible}
        keyExtractor={(item) => item.levelUuid}
        renderItem={renderItem}
        numColumns={2}
        contentContainerStyle={styles.list}
        maintainVisibleContentPosition={{ disabled: true }}
        ListEmptyComponent={
          !index && assetsFailed ? (
            <AssetLoadError />
          ) : rows.length > 0 ? (
            <Text style={styles.filterEmpty}>
              {activeFilter === 'owned' ? t('Chưa sở hữu skin nào trong danh sách.') : t('Bạn đã sở hữu hết các skin yêu thích!')}
            </Text>
          ) : (
          <View style={styles.empty}>
            <Text style={styles.emptyIcon}>♡</Text>
            <Text style={styles.emptyText}>{t('Chưa có skin yêu thích. Nhấn ♡ trên skin trong Kho skin để thêm.')}</Text>
            <Pressable style={styles.emptyButton} onPress={() => router.navigate('/arsenal')}>
              <Text style={styles.emptyButtonText}>{t('MỞ KHO SKIN')}</Text>
            </Pressable>
          </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: { paddingHorizontal: Spacing.lg, paddingTop: Spacing.sm, gap: Spacing.sm },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  title: { color: Colors.text, fontSize: 30, fontWeight: '900', letterSpacing: 2 },
  count: { color: Colors.textMuted, fontSize: 13 },
  notice: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  noticeText: { color: Colors.textMuted, fontSize: 13 },
  pressed: { opacity: 0.7 },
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
  filterEmpty: { color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.xxl, fontSize: 14 },
  // FlashList doesn't support gap → grid spacing via each cell's padding (same as Arsenal).
  list: { paddingHorizontal: Spacing.lg - Spacing.md / 2, paddingTop: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  cell: { flex: 1, paddingHorizontal: Spacing.md / 2, paddingBottom: Spacing.lg, gap: 6 },
  seen: { color: Colors.textMuted, fontSize: 12, paddingHorizontal: 2 },
  seenToday: { color: Colors.owned, fontWeight: '800' },
  stat: { color: Colors.textDim, fontSize: 11, paddingHorizontal: 2 },
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  summaryText: { color: Colors.text, fontSize: 13, lineHeight: 18 },
  flex: { flex: 1 },
  empty: { alignItems: 'center', gap: Spacing.md, paddingTop: Spacing.xxl * 2, paddingHorizontal: Spacing.xl },
  emptyIcon: { color: Colors.textDim, fontSize: 56 },
  emptyText: { color: Colors.textMuted, fontSize: 15, textAlign: 'center', lineHeight: 22 },
  emptyButton: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md },
  emptyButtonText: { color: Colors.white, fontWeight: '900', letterSpacing: 1.5 },
});
