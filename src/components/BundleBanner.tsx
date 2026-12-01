import { Image } from 'expo-image';
import { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { CountdownTimer } from '@/components/CountdownTimer';
import { CurrencyAmount } from '@/components/CurrencyAmount';
import { ItemTile } from '@/components/ItemTile';
import { CURRENCY, ITEM_TYPE } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { getBundle, resolveItemDisplay, useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import type { StoreBundle } from '@/types/riot';

interface Props {
  bundle: StoreBundle;
  /** Unix ms khi Storefront được tải (để quy đổi số giây còn lại). */
  fetchedAt: number;
  onExpire?: () => void;
}

/** Banner gói Bundle đang mở bán: ảnh, giá trọn gói, đồng hồ và danh sách vật phẩm. */
export function BundleBanner({ bundle, fetchedAt, onExpire }: Props) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const info = getBundle(bundle.DataAssetID, index);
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

  return (
    <View style={styles.card}>
      <View style={styles.hero}>
        {info?.displayIcon ? (
          <Image source={info.displayIcon} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
        ) : null}
        <View style={styles.overlay} />
        <View style={styles.heroContent}>
          <Text style={styles.label}>{t('GÓI NỔI BẬT')}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {info?.displayName ?? 'Bundle'}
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
  overlay: { ...StyleSheet.absoluteFill, backgroundColor: '#0F192388' },
  heroContent: { padding: Spacing.md, gap: 4 },
  label: { color: Colors.accent, fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  name: { color: Colors.white, fontSize: 22, fontWeight: '900', textTransform: 'uppercase' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timerLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '800' },
  timerText: { fontSize: 14 },
  items: { gap: Spacing.sm, padding: Spacing.md },
});
