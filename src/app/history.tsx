import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { LoginGate } from '@/components/LoginGate';
import { ProUpsell } from '@/components/ProUpsell';
import { ShopCalendar } from '@/components/ShopCalendar';
import { ShopStats } from '@/components/ShopStats';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { translate, useLocale, useT } from '@/i18n';
import { useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { FREE_HISTORY_DAYS, useProStore } from '@/services/pro';
import { shopDateKey, useShopHistory, type ShopSnapshot } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';

const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function formatDate(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  const weekday = translate(WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? '');
  return `${weekday}, ${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

/** memo: toggling a filter or switching tabs doesn't redraw unchanged days. */
const DayCard = memo(function DayCard({
  snapshot,
  index,
  wishlist,
  isToday,
}: {
  snapshot: ShopSnapshot;
  index: AssetIndex | undefined;
  wishlist: Set<string>;
  isToday: boolean;
}) {
  const t = useT();
  const locale = useLocale();
  const total = snapshot.offers.reduce((sum, o) => sum + o.price, 0);
  return (
    <View style={styles.day}>
      <View style={styles.dayHeader}>
        <Text style={styles.date}>
          {formatDate(snapshot.date)}
          {isToday ? <Text style={styles.today}>  {t('HÔM NAY')}</Text> : null}
        </Text>
        <CurrencyAmount currency="VP" amount={total} size={12} textStyle={styles.total} />
      </View>
      <View style={styles.offers}>
        {snapshot.offers.map((o) => {
          const skin = index?.skinsByLevel[o.levelUuid];
          const tierColor = getTierMeta(skin?.contentTierUuid)?.color ?? Colors.border;
          const wished = wishlist.has(o.levelUuid);
          return (
            <Pressable
              key={o.levelUuid}
              onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: o.levelUuid } })}
              style={[styles.offer, { borderColor: wished ? Colors.accent : tierColor + '55' }]}>
              {wished && <Text style={styles.heart}>♥</Text>}
              <Image
                source={skin?.levels[0]?.displayIcon ?? skin?.displayIcon ?? undefined}
                style={styles.offerImage}
                contentFit="contain"
                transition={0}
                cachePolicy="memory-disk"
              />
              <Text style={styles.offerName} numberOfLines={1}>
                {skin?.displayName ?? t('Skin mới')}
              </Text>
              <Text style={styles.offerPrice}>{o.price.toLocaleString(locale)} VP</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
});

function HistoryContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const puuid = useAuthStore((s) => s.puuid);
  const wishlistIds = useWishlistStore((s) => s.skinLevelUuids);
  const allSnapshots = useShopHistory(puuid);
  const isPro = useProStore((s) => s.isPro);
  // The free version shows the last FREE_HISTORY_DAYS days; older data is still saved and appears as soon as Pro is bought.
  const cutoff = useMemo(
    () => shopDateKey(Date.parse(`${shopDateKey()}T00:00:00Z`) - (FREE_HISTORY_DAYS - 1) * 86_400_000),
    [],
  );
  const snapshots = useMemo(
    () => (isPro ? allSnapshots : allSnapshots.filter((s) => s.date >= cutoff)),
    [allSnapshots, isPro, cutoff],
  );
  const hiddenDays = allSnapshots.length - snapshots.length;
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [view, setView] = useState<'calendar' | 'days' | 'stats'>('calendar');

  const wishlist = useMemo(() => new Set(wishlistIds), [wishlistIds]);
  const today = shopDateKey();

  // Calendar: look up snapshots by date; defaults to today (if saved) or the most recent day with data.
  const byDate = useMemo(() => Object.fromEntries(snapshots.map((s) => [s.date, s])), [snapshots]);
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? (byDate[today] ? today : (snapshots[0]?.date ?? today));
  const selectedSnapshot = byDate[selected];

  const data = useMemo(
    () => (wishlistOnly ? snapshots.filter((s) => s.offers.some((o) => wishlist.has(o.levelUuid))) : snapshots),
    [snapshots, wishlistOnly, wishlist],
  );

  const renderItem = useCallback(
    ({ item }: { item: ShopSnapshot }) => (
      <DayCard snapshot={item} index={index} wishlist={wishlist} isToday={item.date === today} />
    ),
    [index, wishlist, today],
  );

  return (
    // Child screen of the Store: the Stack handles the header (with back button), so no top safe area is needed.
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.header}>
        <Text style={styles.subtitle}>{t('Shop được tự lưu mỗi ngày')}</Text>
        {view === 'days' && (
          <Pressable
            onPress={() => setWishlistOnly((v) => !v)}
            style={[styles.chip, wishlistOnly && styles.chipActive]}>
            <Text style={[styles.chipText, wishlistOnly && styles.chipTextActive]}>{t('♥ Có skin Wishlist')}</Text>
          </Pressable>
        )}
      </View>
      <View style={styles.segment}>
        {([
          ['calendar', 'Lịch'],
          ['days', 'Theo ngày'],
          ['stats', 'Thống kê'],
        ] as const).map(([key, label]) => (
          <Pressable
            key={key}
            onPress={() => setView(key)}
            style={[styles.segmentItem, view === key && styles.segmentActive]}>
            <Text style={[styles.chipText, view === key && styles.chipTextActive]}>{t(label)}</Text>
          </Pressable>
        ))}
      </View>
      {view === 'stats' ? (
        isPro ? (
          <ShopStats snapshots={snapshots} />
        ) : (
          <View style={styles.list}>
            <ProUpsell
              title={t('Thống kê shop')}
              body={t('Skin xuất hiện nhiều nhất, lần cuối gặp skin Wishlist, tỉ lệ bậc hiếm… có trong gói Pro.')}
            />
          </View>
        )
      ) : view === 'calendar' ? (
        <ScrollView contentContainerStyle={styles.list}>
          <ShopCalendar
            snapshots={byDate}
            wishlist={wishlist}
            today={today}
            selected={selected}
            onSelect={setPicked}
          />
          {hiddenDays > 0 && (
            <ProUpsell
              compact
              title={t('Còn {n} ngày cũ hơn', { n: hiddenDays })}
              body={t('Bản miễn phí xem {n} ngày gần nhất. Pro xem toàn bộ lịch sử đã lưu.', { n: FREE_HISTORY_DAYS })}
            />
          )}
          {selectedSnapshot ? (
            <DayCard snapshot={selectedSnapshot} index={index} wishlist={wishlist} isToday={selected === today} />
          ) : !isPro && selected < cutoff && allSnapshots.some((s) => s.date === selected) ? (
            // This day HAS data but is outside the free version's limit — don't wrongly say "not saved".
            <ProUpsell
              compact
              title={formatDate(selected)}
              body={t('Bản miễn phí xem {n} ngày gần nhất. Pro xem toàn bộ lịch sử đã lưu.', { n: FREE_HISTORY_DAYS })}
            />
          ) : (
            <View style={styles.day}>
              <Text style={styles.date}>{formatDate(selected)}</Text>
              <Text style={styles.noData}>
                {t('Ngày này chưa lưu shop. App chỉ lưu được những ngày bạn mở app hoặc tác vụ nền chạy.')}
              </Text>
            </View>
          )}
        </ScrollView>
      ) : (
      <FlatList
        data={data}
        keyExtractor={(s) => s.date}
        renderItem={renderItem}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty}>
            {wishlistOnly
              ? t('Chưa có ngày nào shop xuất hiện skin trong Wishlist.')
              : t('Chưa có lịch sử. Shop sẽ được tự động lưu mỗi ngày khi bạn mở app hoặc khi tác vụ nền chạy.')}
          </Text>
        }
      />
      )}
    </SafeAreaView>
  );
}

export default function HistoryScreen() {
  const t = useT();
  return (
    <LoginGate title={t('Lịch sử')}>
      <HistoryContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
    gap: Spacing.sm,
  },
  subtitle: { color: Colors.textMuted, fontSize: 13, flexShrink: 1 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontWeight: '700', fontSize: 13 },
  chipTextActive: { color: Colors.accent },
  segment: {
    flexDirection: 'row',
    marginHorizontal: Spacing.lg,
    marginTop: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    overflow: 'hidden',
  },
  segmentItem: { flex: 1, alignItems: 'center', paddingVertical: Spacing.sm },
  segmentActive: { backgroundColor: Colors.accentMuted },
  list: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  empty: { color: Colors.textMuted, textAlign: 'center', marginTop: Spacing.xxl, lineHeight: 22 },
  noData: { color: Colors.textMuted, fontSize: 13, lineHeight: 20 },
  day: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  dayHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  date: { color: Colors.text, fontWeight: '800' },
  today: { color: Colors.accent, fontSize: 11, fontWeight: '900' },
  total: { color: Colors.textMuted },
  offers: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  offer: {
    width: '48.5%',
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    gap: 2,
  },
  heart: { position: 'absolute', top: 4, right: 6, color: Colors.accent, fontSize: 14 },
  offerImage: { width: '100%', height: 36 },
  offerName: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  offerPrice: { color: Colors.textMuted, fontSize: 11 },
});
