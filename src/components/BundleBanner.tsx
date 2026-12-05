import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { CountdownTimer } from '@/components/CountdownTimer';
import { CurrencyAmount } from '@/components/CurrencyAmount';
import { ItemTile } from '@/components/ItemTile';
import { CURRENCY, ITEM_TYPE } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { valorantApi } from '@/api/valorantApi';
import {
  ASSET_QUERY_KEY,
  getBundle,
  getSkinByLevelUuid,
  resolveItemDisplay,
  syncAssets,
  useAssetIndex,
} from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import type { StoreBundle } from '@/types/riot';

interface Props {
  bundle: StoreBundle;
  /** Unix ms when the Storefront was loaded (to convert remaining seconds). */
  fetchedAt: number;
  onExpire?: () => void;
}

/** Bundles already force-reloaded with game data in this session (avoids repeat reloads). */
const resyncedBundles = new Set<string>();

/** Banner for the Bundle on sale: image, bundle price, timer and item list. */
export function BundleBanner({ bundle, fetchedAt, onExpire }: Props) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const cachedInfo = getBundle(bundle.DataAssetID, index);
  // A newly released Bundle may not be in the saved dataset yet (only reloaded on patch) → look up that bundle separately.
  const { data: fetchedInfo } = useQuery({
    queryKey: ['bundle-info', bundle.DataAssetID, index?.meta.language],
    queryFn: () => valorantApi.getBundleById(bundle.DataAssetID),
    enabled: !!index && !cachedInfo,
    staleTime: 6 * 60 * 60 * 1000,
  });
  const info = cachedInfo ?? fetchedInfo ?? undefined;
  const queryClient = useQueryClient();
  // valorant-api has the bundle but saved data doesn't → reload everything (the bundle's skins are new too), once per bundle.
  useEffect(() => {
    if (!fetchedInfo || cachedInfo || resyncedBundles.has(bundle.DataAssetID)) return;
    resyncedBundles.add(bundle.DataAssetID);
    syncAssets(true)
      .then((fresh) => queryClient.setQueryData(ASSET_QUERY_KEY, fresh))
      .catch(() => {});
  }, [fetchedInfo, cachedInfo, bundle.DataAssetID, queryClient]);
  const { ready: ownedReady, ownedLevels } = useOwnedItems();

  const { total, base } = useMemo(() => {
    const discounted =
      bundle.TotalDiscountedCost?.[CURRENCY.VP] ??
      bundle.Items.reduce((sum, i) => sum + (i.CurrencyID === CURRENCY.VP ? i.DiscountedPrice : 0), 0);
    const baseCost =
      bundle.TotalBaseCost?.[CURRENCY.VP] ??
      bundle.Items.reduce((sum, i) => sum + (i.CurrencyID === CURRENCY.VP ? i.BasePrice : 0), 0);
    return { total: discounted, base: baseCost };
  }, [bundle]);

  const items = useMemo(
    () =>
      bundle.Items.filter((i) => i.Item.ItemTypeID !== ITEM_TYPE.CURRENCY).map((i) => ({
        key: i.Item.ItemID,
        display: resolveItemDisplay(i.Item.ItemTypeID, i.Item.ItemID, index),
        price: i.DiscountedPrice,
      })),
    [bundle, index],
  );

  // Fallback when bundle data is still missing: name = common part of the skin names (weapon name removed), image = first skin.
  const fallback = useMemo(() => {
    const counts = new Map<string, number>();
    let image: string | null = null;
    for (const i of items) {
      const uuid = i.display.skinLevelUuid;
      if (!uuid) continue;
      image ??= i.display.image;
      const skin = getSkinByLevelUuid(uuid, index);
      const theme = skin ? skin.displayName.replace(skin.weaponName, '').trim() : '';
      if (theme) counts.set(theme, (counts.get(theme) ?? 0) + 1);
    }
    const name = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
    return { name, image };
  }, [items, index]);

  return (
    <View style={styles.card}>
      <View style={styles.hero}>
        {info?.displayIcon ? (
          <Image source={info.displayIcon} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : fallback.image ? (
          <Image source={fallback.image} style={styles.fallbackImage} contentFit="contain" transition={200} />
        ) : (
          <View style={styles.placeholder}>
            <Text style={styles.placeholderText}>{t('Gói mới ra mắt — ảnh và tên sẽ tự hiện khi dữ liệu game được cập nhật.')}</Text>
          </View>
        )}
        <View style={styles.overlay} />
        <View style={styles.heroContent}>
          <Text style={styles.label}>{t('GÓI NỔI BẬT')}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {info?.displayName ?? fallback.name ?? t('GÓI MỚI')}
          </Text>
          <View style={styles.row}>
            <CurrencyAmount
              currency="VP"
              amount={total}
              size={16}
              strikeAmount={base > total ? base : undefined}
            />
            <View style={styles.timer}>
              <Text style={styles.timerLabel}>{t('CÒN')}</Text>
              <CountdownTimer
                endAt={fetchedAt + bundle.DurationRemainingInSeconds * 1000}
                onExpire={onExpire}
                style={styles.timerText}
              />
            </View>
          </View>
        </View>
      </View>
      {items.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.items}>
          {items.map((i) => (
            <ItemTile
              key={i.key}
              item={i.display}
              price={i.price}
              owned={ownedReady && !!i.display.skinLevelUuid && ownedLevels.has(i.display.skinLevelUuid)}
              compact
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  hero: { height: 170, justifyContent: 'flex-end' },
  placeholder: { ...StyleSheet.absoluteFill, padding: Spacing.md, paddingTop: Spacing.lg },
  placeholderText: { color: Colors.textMuted, fontSize: 13, fontWeight: '600', fontStyle: 'italic' },
  fallbackImage: { position: 'absolute', top: Spacing.md, left: Spacing.lg, right: Spacing.lg, bottom: 70 },
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: Colors.background + '88' },
  heroContent: { padding: Spacing.md, gap: 4 },
  label: { color: Colors.accent, fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  name: { color: Colors.white, fontSize: 22, fontWeight: '900', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timerLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '800' },
  timerText: { fontSize: 14 },
  items: { gap: Spacing.sm, padding: Spacing.md },
});
