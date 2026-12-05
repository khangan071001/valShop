import { FlashList } from '@shopify/flash-list';
import { Image } from 'expo-image';
import { memo, useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { ProUpsell } from '@/components/ProUpsell';
import { Skeleton } from '@/components/ui/Skeleton';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { useAccessoryWishlistStore } from '@/store/useAccessoryWishlistStore';

type Kind = 'fav' | 'buddy' | 'card' | 'spray' | 'title';

interface Item {
  id: string;
  kind: Exclude<Kind, 'fav'>;
  name: string;
  image: string | null;
}

const TABS: [Kind, string][] = [
  ['fav', '❤ Đã chọn'],
  ['buddy', 'Móc khóa'],
  ['card', 'Thẻ'],
  ['spray', 'Hình xịt'],
  ['title', 'Danh hiệu'],
];

const Tile = memo(function Tile({ item, active, onToggle }: { item: Item; active: boolean; onToggle: (id: string) => void }) {
  return (
    <Pressable
      onPress={() => onToggle(item.id)}
      style={({ pressed }) => [styles.tile, active && styles.tileActive, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}>
      <View style={styles.imageBox}>
        {item.image ? (
          <Image source={item.image} style={styles.image} contentFit="contain" cachePolicy="memory-disk" recyclingKey={item.id} />
        ) : (
          <Text style={styles.titleText} numberOfLines={2}>
            “{item.name}”
          </Text>
        )}
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {item.name}
      </Text>
      <Text style={[styles.heart, active && styles.heartActive]}>{active ? '♥' : '♡'}</Text>
    </Pressable>
  );
});

function Content() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const ids = useAccessoryWishlistStore((s) => s.itemIds);
  const toggle = useAccessoryWishlistStore((s) => s.toggle);
  const [tab, setTab] = useState<Kind>('buddy');
  const [query, setQuery] = useState('');

  // All purchasable accessories (skip hidden items — only obtainable via events / Battle Pass).
  const all = useMemo<Item[]>(() => {
    if (!index) return [];
    const out: Item[] = [];
    for (const [id, b] of Object.entries(index.buddiesByLevel)) {
      if (!b.isHiddenIfNotOwned) out.push({ id, kind: 'buddy', name: b.displayName, image: b.displayIcon });
    }
    for (const c of Object.values(index.playerCards)) {
      if (!c.isHiddenIfNotOwned) out.push({ id: c.uuid, kind: 'card', name: c.displayName, image: c.smallArt ?? c.displayIcon });
    }
    for (const s of Object.values(index.sprays)) {
      out.push({ id: s.uuid, kind: 'spray', name: s.displayName, image: s.fullTransparentIcon ?? s.displayIcon });
    }
    for (const ti of Object.values(index.playerTitles)) {
      const name = ti.titleText ?? ti.displayName;
      if (!ti.isHiddenIfNotOwned && name) out.push({ id: ti.uuid, kind: 'title', name, image: null });
    }
    return out.sort((a, b) => a.name.localeCompare(b.name));
  }, [index]);

  const selected = useMemo(() => new Set(ids), [ids]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((it) => (tab === 'fav' ? selected.has(it.id) : it.kind === tab) && (!q || it.name.toLowerCase().includes(q)));
  }, [all, tab, query, selected]);

  const renderItem = useCallback(
    ({ item }: { item: Item }) => (
      <View style={styles.cell}>
        <Tile item={item} active={selected.has(item.id)} onToggle={toggle} />
      </View>
    ),
    [selected, toggle],
  );

  if (!index) {
    return (
      <View style={styles.pad}>
        <Skeleton height={44} />
        <Skeleton height={300} />
      </View>
    );
  }

  return (
    <FlashList
      data={visible}
      numColumns={3}
      keyExtractor={(it) => it.id}
      renderItem={renderItem}
      extraData={selected}
      contentContainerStyle={styles.list}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.intro}>
            {t('Chọn phụ kiện bạn muốn — app báo khi chúng có trong cửa hàng Phụ kiện (đổi mỗi tuần).')}
          </Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('Tìm phụ kiện…')}
            placeholderTextColor={Colors.textDim}
            style={styles.search}
          />
          <View style={styles.tabs}>
            {TABS.map(([k, label]) => (
              <Pressable key={k} onPress={() => setTab(k)} style={[styles.tab, tab === k && styles.tabActive]}>
                <Text style={[styles.tabText, tab === k && styles.tabTextActive]} numberOfLines={1}>
                  {k === 'fav' ? `${t(label)} ${ids.length}` : t(label)}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      }
      ListEmptyComponent={
        <Text style={styles.empty}>
          {tab === 'fav' ? t('Chưa chọn phụ kiện nào. Chạm ♡ trên phụ kiện để thêm.') : t('Không tìm thấy phụ kiện.')}
        </Text>
      }
    />
  );
}

export default function AccessoryWishlistScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  if (isPro) return <Content />;
  return (
    <View style={styles.center}>
      <ProUpsell
        title={t('Phụ kiện yêu thích')}
        body={t('Chọn móc khóa, thẻ, hình xịt, danh hiệu bạn muốn và được báo khi chúng lên cửa hàng Phụ kiện — có trong gói Pro.')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  pad: { padding: Spacing.lg, gap: Spacing.md },
  list: { paddingHorizontal: Spacing.lg - 4, paddingBottom: Spacing.xxl * 2 },
  header: { gap: Spacing.sm, paddingHorizontal: 4, paddingTop: Spacing.lg, paddingBottom: Spacing.md },
  intro: { ...Type.caption, lineHeight: 19 },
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
  tabs: { flexDirection: 'row', gap: 6 },
  tab: { flex: 1, alignItems: 'center', borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingVertical: 7 },
  tabActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  tabText: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: Colors.accent },
  cell: { flex: 1, padding: 4 },
  tile: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    gap: 4,
    minHeight: 150,
  },
  tileActive: { borderColor: Colors.accent },
  imageBox: { height: 72, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  titleText: { color: Colors.text, fontStyle: 'italic', fontWeight: '700', textAlign: 'center', fontSize: 12 },
  name: { color: Colors.text, fontSize: 11, fontWeight: '700' },
  heart: { position: 'absolute', top: 4, right: 6, fontSize: 16, color: Colors.textMuted },
  heartActive: { color: Colors.accent },
  empty: { ...Type.caption, textAlign: 'center', marginTop: Spacing.xl },
  pressed: { opacity: 0.8 },
});
