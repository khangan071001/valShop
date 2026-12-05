import { Image } from 'expo-image';
import { useEffect } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { VpNeedLine } from '@/components/VpCalc';
import { WishlistButton } from '@/components/WishlistButton';
import { getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import type { IndexedSkin } from '@/types/valorant';

interface Props {
  skin: IndexedSkin | undefined;
  skinLevelUuid: string;
  basePrice: number;
  discountedPrice: number;
  discountPercent: number;
  /** Current VP balance → shows the enough / short line. */
  balance?: number;
  revealed: boolean;
  /** Small line under the price, e.g. "Daily shop: 3 times". */
  note?: string;
  onReveal: () => void;
  onOpen: () => void;
}

const DURATION = 600;

/** 3D flip card: the back is a mystery logo, the front is the skin + % discount. */
export function NightMarketCard({
  skin,
  skinLevelUuid,
  basePrice,
  discountedPrice,
  discountPercent,
  balance,
  revealed,
  note,
  onReveal,
  onOpen,
}: Props) {
  const t = useT();
  const progress = useSharedValue(revealed ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(revealed ? 1 : 0, { duration: DURATION, easing: Easing.out(Easing.cubic) });
  }, [revealed, progress]);

  const backStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${interpolate(progress.value, [0, 1], [0, 180])}deg` }],
    opacity: progress.value < 0.5 ? 1 : 0,
  }));

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ perspective: 900 }, { rotateY: `${interpolate(progress.value, [0, 1], [-180, 0])}deg` }],
    opacity: progress.value >= 0.5 ? 1 : 0,
  }));

  const tierColor = getTierMeta(skin?.contentTierUuid)?.color ?? Colors.border;
  const image = skin?.levels[0]?.displayIcon ?? skin?.displayIcon;

  return (
    <Pressable onPress={revealed ? onOpen : onReveal} style={styles.wrapper}>
      {/* Back side (not revealed) */}
      <Animated.View style={[styles.face, styles.back, backStyle]} pointerEvents={revealed ? 'none' : 'auto'}>
        <Text style={styles.backMark}>?</Text>
        <Text style={styles.backHint}>{t('NHẤN ĐỂ LẬT')}</Text>
      </Animated.View>

      {/* Front side (revealed) */}
      <Animated.View
        style={[styles.face, { borderColor: tierColor, backgroundColor: tierColor + '18' }, frontStyle]}
        pointerEvents={revealed ? 'auto' : 'none'}>
        <View style={styles.header}>
          <View style={styles.discount}>
            <Text style={styles.discountText}>-{discountPercent}%</Text>
          </View>
          <WishlistButton skinLevelUuid={skinLevelUuid} size={20} />
        </View>
        {image ? <Image source={image} style={styles.image} contentFit="contain" /> : <View style={styles.image} />}
        <Text style={styles.name} numberOfLines={2}>
          {skin?.displayName ?? t('Skin mới')}
        </Text>
        <CurrencyAmount currency="VP" amount={discountedPrice} strikeAmount={basePrice} size={14} />
        {balance !== undefined && <VpNeedLine price={discountedPrice} balance={balance} />}
        {note ? (
          <Text style={styles.note} numberOfLines={1}>
            {note}
          </Text>
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, height: 272 },
  note: { color: Colors.textMuted, fontSize: 10, fontWeight: '700' },
  face: {
    ...StyleSheet.absoluteFill,
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
    backfaceVisibility: 'hidden',
  },
  back: {
    backgroundColor: Colors.surfaceAlt,
    borderColor: Colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backMark: { color: Colors.accent, fontSize: 64, fontWeight: '900' },
  backHint: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 2 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  discount: { backgroundColor: Colors.accent, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm },
  discountText: { color: Colors.white, fontWeight: '900', fontSize: 13 },
  image: { width: '100%', height: 70 },
  name: { color: Colors.text, fontSize: 13, fontWeight: '800', flex: 1 },
});
