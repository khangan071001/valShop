import { Image } from 'expo-image';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { WishlistButton } from '@/components/WishlistButton';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import type { IndexedSkin } from '@/types/valorant';

interface Props {
  skin: IndexedSkin;
  skinLevelUuid: string;
  /** VP price (Phase 3 — Storefront). */
  price?: number;
  /** Owned — show the OWNED label instead of the Wishlist button. */
  owned?: boolean;
  onPress?: () => void;
}

function SkinCardBase({ skin, skinLevelUuid, price, owned, onPress }: Props) {
  const t = useT();
  const tier = getTierMeta(skin.contentTierUuid);
  const tierColor = tier?.color ?? Colors.border;
  const image = skin.levels[0]?.displayIcon ?? skin.displayIcon ?? skin.chromas[0]?.fullRender;

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        { borderColor: tierColor + '66', backgroundColor: tierColor + '14' },
        pressed && styles.pressed,
      ]}>
      <View style={[styles.tierBar, { backgroundColor: tierColor }]} />
      <View style={styles.header}>
        <Text style={[styles.tier, { color: tierColor }]} numberOfLines={1}>
          {tier?.name ?? '—'}
        </Text>
        {owned ? (
          <View style={styles.ownedBadge}>
            <Text style={styles.ownedText}>{t('✓ ĐÃ CÓ')}</Text>
          </View>
        ) : (
          <WishlistButton skinLevelUuid={skinLevelUuid} size={20} />
        )}
      </View>
      <Image
        source={image ?? undefined}
        style={styles.image}
        contentFit="contain"
        // No fade: FlashList recycles cells while scrolling, re-fading each time would cost frames on Android.
        transition={0}
        recyclingKey={skinLevelUuid}
        cachePolicy="memory-disk"
      />
      <Text style={styles.name} numberOfLines={2}>
        {skin.displayName}
      </Text>
      <View style={styles.footer}>
        <Text style={styles.weapon} numberOfLines={1}>
          {skin.weaponName}
        </Text>
        {price !== undefined && <Text style={styles.price}>{price.toLocaleString('vi-VN')} VP</Text>}
      </View>
    </Pressable>
  );
}

export const SkinCard = memo(SkinCardBase);

const styles = StyleSheet.create({
  card: {
    flex: 1,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    paddingTop: Spacing.md + 3,
    overflow: 'hidden',
    gap: Spacing.sm,
  },
  pressed: { opacity: 0.8 },
  tierBar: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tier: { fontSize: 11, fontWeight: '700', letterSpacing: 1, textTransform: 'uppercase', flex: 1 },
  image: { width: '100%', height: 64 },
  name: { color: Colors.text, fontSize: 14, fontWeight: '700', minHeight: 36 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  weapon: { color: Colors.textMuted, fontSize: 12, flex: 1 },
  price: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  ownedBadge: {
    backgroundColor: Colors.owned + '26',
    borderWidth: 1,
    borderColor: Colors.owned,
    borderRadius: Radius.sm,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  ownedText: { color: Colors.owned, fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
});
