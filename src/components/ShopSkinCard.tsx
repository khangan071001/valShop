import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { VpNeedLine } from '@/components/VpCalc';
import { WishlistButton } from '@/components/WishlistButton';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import type { IndexedSkin } from '@/types/valorant';

interface Props {
  skin: IndexedSkin;
  skinLevelUuid: string;
  price?: number;
  /** Current VP balance. Not passed (wallet not loaded / taking a screenshot) → hide the VP calculation line. */
  balance?: number;
  /** Small label at the image's top-left, e.g. "🆕 First seen". */
  badge?: string;
  onPress: () => void;
}

/**
 * Horizontal full-width skin card for the Shop: large image on a rarity-colored background, color strip on the left edge,
 * large name + VP price. The image has a fixed frame so the layout doesn't jump once it loads.
 */
function ShopSkinCardBase({ skin, skinLevelUuid, price, balance, badge, onPress }: Props) {
  const tier = getTierMeta(skin.contentTierUuid);
  const color = tier?.color ?? Colors.border;
  const image = skin.levels[0]?.displayIcon ?? skin.displayIcon ?? skin.chromas[0]?.fullRender;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, { borderLeftColor: color }, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={skin.displayName}>
      <View style={[styles.hero, { backgroundColor: color + '24' }]}>
        <Image
          source={image ?? undefined}
          style={styles.image}
          contentFit="contain"
          transition={0}
          recyclingKey={skinLevelUuid}
          cachePolicy="memory-disk"
        />
        {badge ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge}</Text>
          </View>
        ) : null}
        <View style={styles.heart}>
          <WishlistButton skinLevelUuid={skinLevelUuid} size={22} />
        </View>
      </View>
      <View style={styles.info}>
        <View style={styles.nameBlock}>
          <Text style={styles.name} numberOfLines={1}>
            {skin.displayName}
          </Text>
          <View style={styles.meta}>
            {tier && (
              <View style={[styles.tier, { borderColor: color }]}>
                <Text style={[styles.tierText, { color }]}>{tier.name}</Text>
              </View>
            )}
            <Text style={styles.weapon} numberOfLines={1}>
              {skin.weaponName}
            </Text>
          </View>
        </View>
        {price !== undefined && (
          <View style={styles.priceBlock}>
            <CurrencyAmount currency="VP" amount={price} size={18} />
            {balance !== undefined ? <VpNeedLine price={price} balance={balance} /> : null}
          </View>
        )}
      </View>
    </Pressable>
  );
}

export const ShopSkinCard = memo(ShopSkinCardBase);

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderLeftWidth: 4,
    // Color strip on one edge → no rounded corners (keeps Valorant's sharp-edged look).
    borderRadius: 0,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
  hero: { height: 118, alignItems: 'center', justifyContent: 'center', paddingHorizontal: Spacing.xl },
  image: { width: '100%', height: 84 },
  heart: { position: 'absolute', top: Spacing.sm, right: Spacing.sm },
  badge: {
    position: 'absolute',
    top: Spacing.sm,
    left: Spacing.sm,
    backgroundColor: Colors.background + 'E6',
    borderRadius: Radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  badgeText: { color: Colors.text, fontSize: 11, fontWeight: '800' },
  info: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  nameBlock: { flex: 1, gap: 4 },
  priceBlock: { alignItems: 'flex-end', gap: 4 },
  name: { ...Type.subtitle, fontSize: 17 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  tier: { borderWidth: 1, borderRadius: Radius.sm, paddingHorizontal: 5, paddingVertical: 1 },
  tierText: { fontSize: 10, fontWeight: '900', letterSpacing: 1, textTransform: 'uppercase' },
  weapon: { ...Type.caption, fontSize: 12, flexShrink: 1 },
});
