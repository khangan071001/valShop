import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useDeferredValue, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { ProUpsell } from '@/components/ProUpsell';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppearanceStats } from '@/services/appearanceStats';
import { useAssetIndex } from '@/services/assetMapper';
import { estimateSkinPrice } from '@/services/collectionValue';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { shopDateKey, useShopHistory } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';
import type { IndexedSkin } from '@/types/valorant';
import { AssetLoadError, useAssetLoadFailed } from '@/components/AssetLoadError';

const DAY_MS = 86_400_000;

interface Entry {
  levelUuid: string;
  skin: IndexedSkin;
}

const collator = new Intl.Collator(undefined, { sensitivity: 'base' });

/** Picker for the second skin: defaults to the same weapon type as skin A, searchable by name. */
function Picker({ base, onPick }: { base: Entry; onPick: (levelUuid: string) => void }) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const [query, setQuery] = useState('');
  // Typing stays responsive: filter on a deferred copy of the query.
  const deferredQuery = useDeferredValue(query);
  // Sorted once per data load (shared Collator — localeCompare is slow on Hermes), not on every keystroke.
  const sorted = useMemo(() => {
    if (!index) return [];
    return Object.entries(index.skinsByLevel)
      .filter(([, s]) => s.contentTierUuid)
      .map(([levelUuid, skin]) => ({ levelUuid, skin, name: skin.displayName.toLowerCase() }))
      .sort((a, b) => collator.compare(a.skin.displayName, b.skin.displayName));
  }, [index]);
  const list = useMemo(() => {
    const q = deferredQuery.trim().toLowerCase();
    const out: Entry[] = [];
    for (const e of sorted) {
      if (e.levelUuid === base.levelUuid) continue;
      if (q ? e.name.includes(q) : e.skin.weaponUuid === base.skin.weaponUuid) out.push({ levelUuid: e.levelUuid, skin: e.skin });
      if (out.length >= 200) break;
    }
    return out;
  }, [sorted, deferredQuery, base]);

  const renderItem = useCallback(
    ({ item }: { item: Entry }) => {
      const tier = getTierMeta(item.skin.contentTierUuid);
      return (
        <Pressable
          onPress={() => onPick(item.levelUuid)}
          style={({ pressed }) => [styles.pickRow, { borderLeftColor: tier?.color ?? Colors.border }, pressed && styles.pressed]}>
          <Image source={item.skin.levels[0]?.displayIcon ?? item.skin.displayIcon ?? undefined} style={styles.pickImage} contentFit="contain" cachePolicy="memory-disk" recyclingKey={item.levelUuid} />
          <Text style={styles.pickName} numberOfLines={1}>
            {item.skin.displayName}
          </Text>
        </Pressable>
      );
    },
    [onPick],
  );

  return (
    <FlashList
      data={list}
      keyExtractor={(e) => e.levelUuid}
      renderItem={renderItem}
      contentContainerStyle={styles.pickList}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.pickHeader}>
          <Text style={styles.caption}>
            {t('So sánh với {name} — chọn skin thứ hai:', { name: base.skin.displayName })}
          </Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('Tìm skin bất kỳ… (để trống = cùng loại súng)')}
            placeholderTextColor={Colors.textDim}
            style={styles.search}
          />
        </View>
      }
    />
  );
}

function useSkinFacts(entry: Entry | undefined) {
  const puuid = useAuthStore((s) => s.puuid);
  const history = useShopHistory(puuid);
  const stats = useAppearanceStats();
  const owned = useOwnedItems();
  const today = shopDateKey();
  return useMemo(() => {
    if (!entry) return null;
    const { skin, levelUuid } = entry;
    let seenPrice: number | null = null;
    for (const snap of history) {
      // Daily shop prices only — Night Market prices are discounted, not the skin's real price.
      const o = snap.offers.find((x) => x.levelUuid === levelUuid);
      if (o) {
        seenPrice = o.price;
        break;
      }
    }
    const st = stats.bySkin.get(levelUuid);
    return {
      tier: getTierMeta(skin.contentTierUuid),
      price: seenPrice ?? estimateSkinPrice(skin.contentTierUuid, skin.weaponCategory),
      priceExact: seenPrice !== null,
      levels: skin.levels.length,
      chromas: skin.chromas,
      hasVideo: skin.levels.some((l) => l.streamedVideo) || skin.chromas.some((c) => c.streamedVideo),
      hasFinisher: skin.levels.some((l) => l.levelItem?.includes('Finisher')),
      owned: owned.ready ? owned.ownedLevels.has(levelUuid) : null,
      seen: st ? st.daily + st.night : 0,
      lastSeenDays: st ? Math.round((Date.parse(today) - Date.parse(st.last)) / DAY_MS) : null,
    };
  }, [entry, history, stats, owned.ready, owned.ownedLevels, today]);
}

type Facts = NonNullable<ReturnType<typeof useSkinFacts>>;

/** Single skin column: image, name, variant swatches; tap to open the detail page (watch the video). */
function SkinColumn({ e, facts }: { e: Entry; facts: Facts }) {
  const t = useT();
  const tier = getTierMeta(e.skin.contentTierUuid);
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: e.levelUuid } })}
      style={({ pressed }) => [styles.col, { borderColor: (tier?.color ?? Colors.border) + '88' }, pressed && styles.pressed]}>
      <Image source={e.skin.levels[0]?.displayIcon ?? e.skin.displayIcon ?? undefined} style={styles.colImage} contentFit="contain" cachePolicy="memory-disk" />
      <Text style={styles.colName} numberOfLines={2}>
        {e.skin.displayName}
      </Text>
      <View style={styles.swatches}>
        {facts.chromas.slice(0, 5).map((c) =>
          c.swatch ? <Image key={c.uuid} source={c.swatch} style={styles.swatch} cachePolicy="memory-disk" /> : null,
        )}
      </View>
      <Text style={styles.link}>{t('Xem video ›')}</Text>
    </Pressable>
  );
}

function CompareContent() {
  const t = useT();
  const { a, b } = useLocalSearchParams<{ a: string; b?: string }>();
  const { data: index } = useAssetIndex();
  const assetsFailed = useAssetLoadFailed();
  const resolve = (id: string | undefined): Entry | undefined => {
    if (!index || !id) return undefined;
    const levelUuid = index.levelUuidBySkinUuid[id] ?? id;
    const skin = index.skinsByLevel[levelUuid];
    return skin ? { levelUuid, skin } : undefined;
  };
  const left = resolve(a);
  const right = resolve(b);
  const fa = useSkinFacts(left);
  const fb = useSkinFacts(right);

  if (!index) return assetsFailed ? <AssetLoadError /> : null;
  if (!left) return <Text style={[styles.caption, styles.pad]}>{t('Không tìm thấy skin.')}</Text>;
  if (!right) return <Picker base={left} onPick={(id) => router.setParams({ b: id })} />;
  if (!fa || !fb) return null;

  const yes = '✓';
  const no = '—';
  const rows: { label: string; a: string; b: string; better?: 'a' | 'b' | null }[] = [
    { label: t('Bậc'), a: fa.tier?.name ?? no, b: fb.tier?.name ?? no, better: cmp(fa.tier?.rank, fb.tier?.rank) },
    {
      label: t('Giá'),
      a: fa.price ? `${fa.price.toLocaleString('vi-VN')} VP${fa.priceExact ? '' : '*'}` : no,
      b: fb.price ? `${fb.price.toLocaleString('vi-VN')} VP${fb.priceExact ? '' : '*'}` : no,
      better: cmp(fb.price ?? undefined, fa.price ?? undefined), // cheaper = better
    },
    { label: t('Cấp nâng cấp'), a: String(fa.levels), b: String(fb.levels), better: cmp(fa.levels, fb.levels) },
    { label: t('Biến thể màu'), a: String(fa.chromas.length), b: String(fb.chromas.length), better: cmp(fa.chromas.length, fb.chromas.length) },
    { label: t('Video hiệu ứng'), a: fa.hasVideo ? yes : no, b: fb.hasVideo ? yes : no },
    { label: t('Đòn kết liễu'), a: fa.hasFinisher ? yes : no, b: fb.hasFinisher ? yes : no },
    { label: t('Đã sở hữu'), a: fa.owned === null ? no : fa.owned ? yes : no, b: fb.owned === null ? no : fb.owned ? yes : no },
    { label: t('Lên shop của bạn'), a: t('{n} lần', { n: fa.seen }), b: t('{n} lần', { n: fb.seen }) },
    {
      label: t('Lần cuối'),
      a: fa.lastSeenDays === null ? no : fa.lastSeenDays <= 0 ? t('Hôm nay') : t('{n} ngày trước', { n: fa.lastSeenDays }),
      b: fb.lastSeenDays === null ? no : fb.lastSeenDays <= 0 ? t('Hôm nay') : t('{n} ngày trước', { n: fb.lastSeenDays }),
    },
  ];

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.cols}>
        <SkinColumn e={left} facts={fa} />
        <Text style={styles.vs}>VS</Text>
        <SkinColumn e={right} facts={fb} />
      </View>

      <View style={styles.table}>
        {rows.map((r) => (
          <View key={r.label} style={styles.tr}>
            <Text style={[styles.cell, r.better === 'a' && styles.win]}>{r.a}</Text>
            <Text style={styles.rowLabel}>{r.label}</Text>
            <Text style={[styles.cell, styles.right, r.better === 'b' && styles.win]}>{r.b}</Text>
          </View>
        ))}
      </View>
      <Text style={styles.caption}>{t('* Giá ước tính theo bậc (Riot đã tắt API bảng giá). Giá không có dấu * là giá thật từng thấy trong shop của bạn.')}</Text>

      <Pressable onPress={() => router.setParams({ b: '' })} style={({ pressed }) => [styles.changeBtn, pressed && styles.pressed]}>
        <Text style={styles.changeText}>{t('⇄ Chọn skin khác để so sánh')}</Text>
      </Pressable>
    </ScrollView>
  );
}

/** Which side "wins": the larger number wins. Equal / missing data → no highlight. */
function cmp(x: number | undefined, y: number | undefined): 'a' | 'b' | null {
  if (x === undefined || y === undefined || x === y) return null;
  return x > y ? 'a' : 'b';
}

export default function CompareScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  if (isPro) return <CompareContent />;
  return (
    <View style={styles.center}>
      <ProUpsell title={t('So sánh skin')} body={t('Đặt 2 skin cạnh nhau: bậc, giá, số cấp, biến thể màu, video, số lần lên shop — có trong gói Pro.')} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.md, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  pad: { padding: Spacing.lg },
  caption: { ...Type.caption, fontSize: 12, lineHeight: 17 },
  cols: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  vs: { color: Colors.accent, fontWeight: '900', fontSize: 14 },
  col: { flex: 1, backgroundColor: Colors.surface, borderWidth: 1, borderRadius: Radius.md, padding: Spacing.sm, gap: 6, alignItems: 'center' },
  colImage: { width: '100%', height: 64 },
  colName: { color: Colors.text, fontWeight: '800', fontSize: 13, textAlign: 'center' },
  swatches: { flexDirection: 'row', gap: 4, minHeight: 18 },
  swatch: { width: 18, height: 18, borderRadius: 9 },
  link: { color: Colors.accent, fontSize: 12, fontWeight: '700' },
  table: { backgroundColor: Colors.surface, borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: Spacing.xs },
  tr: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: Spacing.md, paddingVertical: 9, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Colors.border },
  rowLabel: { ...Type.caption, fontSize: 11, width: 110, textAlign: 'center' },
  cell: { flex: 1, color: Colors.text, fontWeight: '700', fontSize: 13 },
  right: { textAlign: 'right' },
  win: { color: Colors.win },
  changeBtn: { alignSelf: 'center', paddingVertical: Spacing.sm },
  changeText: { color: Colors.accent, fontWeight: '800' },
  pickList: { padding: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  pickHeader: { gap: Spacing.sm, marginBottom: Spacing.md },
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
  pickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderLeftWidth: 3,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  pickImage: { width: 90, height: 32 },
  pickName: { color: Colors.text, fontWeight: '700', fontSize: 14, flex: 1 },
  pressed: { opacity: 0.8 },
});
