import { Image } from 'expo-image';
import { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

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

const SPLIT_DURATION = 520;

/** Geometric tier emblem shown on the mystery shutter (like VALORANT's Night Market cards). */
function tierEmblem(rank: number | undefined): string {
  if (rank === undefined) return '?';
  if (rank >= 3) return '✦'; // Exclusive / Ultra
  if (rank === 2) return '◆'; // Premium
  if (rank === 1) return '◇'; // Deluxe
  return '○'; // Select
}

/** VALORANT-style 4-corner quadrant burst reveal: crosshair light ignites, 4 panels fly to the 4 corners, glow + shimmer. */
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
  const tier = getTierMeta(skin?.contentTierUuid);
  const tierColor = tier?.color ?? Colors.accent;
  const isHighTier = (tier?.rank ?? 0) >= 2;

  // 0 = closed 4-corner shutter, 1 = fully opened revealing the front face.
  const open = useSharedValue(revealed ? 1 : 0);
  const seam = useSharedValue(0);
  const pressScale = useSharedValue(1);
  const flash = useSharedValue(0);
  const shimmer = useSharedValue(0);
  const cardWidth = useSharedValue(180);
  const cardHeight = useSharedValue(272);
  const wasRevealed = useRef(revealed);

  useEffect(() => {
    const justRevealed = revealed && !wasRevealed.current;
    wasRevealed.current = revealed;

    if (!revealed) {
      open.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) });
      seam.value = 0;
      flash.value = 0;
      shimmer.value = 0;
      return;
    }

    if (justRevealed) {
      // 1. Crosshair light (+) ignites from center before the 4 corners burst apart.
      seam.value = 0;
      seam.value = withSequence(
        withTiming(1, { duration: 140, easing: Easing.out(Easing.quad) }),
        withTiming(2, { duration: 320, easing: Easing.out(Easing.cubic) }),
      );
      // 2. All 4 corner quadrants fly diagonally outward.
      open.value = withDelay(
        100,
        withTiming(1, { duration: SPLIT_DURATION, easing: Easing.inOut(Easing.cubic) }),
      );
      // 3. Tier-colored glow flash as the skin emerges.
      flash.value = 0;
      flash.value = withDelay(
        120,
        withSequence(
          withTiming(isHighTier ? 0.58 : 0.32, { duration: 130, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) }),
        ),
      );
      // 4. Diagonal shimmer sweep across the revealed card.
      shimmer.value = 0;
      shimmer.value = withDelay(
        250,
        withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) }),
      );
    } else {
      open.value = 1;
    }
  }, [revealed, isHighTier, open, seam, flash, shimmer]);

  const shellStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pressScale.value }],
  }));

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(open.value, [0, 1], [0.9, 1]) }],
    opacity: interpolate(open.value, [0, 0.2, 1], [0.35, 1, 1]),
  }));

  const tlStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -interpolate(open.value, [0, 1], [0, cardWidth.value * 0.55 + 8]) },
      { translateY: -interpolate(open.value, [0, 1], [0, cardHeight.value * 0.55 + 8]) },
    ],
    opacity: interpolate(open.value, [0, 0.78, 1], [1, 1, 0]),
  }));

  const trStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(open.value, [0, 1], [0, cardWidth.value * 0.55 + 8]) },
      { translateY: -interpolate(open.value, [0, 1], [0, cardHeight.value * 0.55 + 8]) },
    ],
    opacity: interpolate(open.value, [0, 0.78, 1], [1, 1, 0]),
  }));

  const blStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -interpolate(open.value, [0, 1], [0, cardWidth.value * 0.55 + 8]) },
      { translateY: interpolate(open.value, [0, 1], [0, cardHeight.value * 0.55 + 8]) },
    ],
    opacity: interpolate(open.value, [0, 0.78, 1], [1, 1, 0]),
  }));

  const brStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(open.value, [0, 1], [0, cardWidth.value * 0.55 + 8]) },
      { translateY: interpolate(open.value, [0, 1], [0, cardHeight.value * 0.55 + 8]) },
    ],
    opacity: interpolate(open.value, [0, 0.78, 1], [1, 1, 0]),
  }));

  const coverContentStyle = useAnimatedStyle(() => ({
    opacity: interpolate(open.value, [0, 0.22], [1, 0]),
    transform: [{ scale: interpolate(open.value, [0, 0.22], [1, 1.14]) }],
  }));

  const seamVStyle = useAnimatedStyle(() => ({
    opacity: interpolate(seam.value, [0, 0.15, 1, 2], [0, 1, 1, 0]),
    transform: [
      { scaleY: interpolate(seam.value, [0, 1, 2], [0.05, 1, 1]) },
      { scaleX: interpolate(seam.value, [0, 1, 2], [1, 1.4, 4]) },
    ],
  }));

  const seamHStyle = useAnimatedStyle(() => ({
    opacity: interpolate(seam.value, [0, 0.15, 1, 2], [0, 1, 1, 0]),
    transform: [
      { scaleX: interpolate(seam.value, [0, 1, 2], [0.05, 1, 1]) },
      { scaleY: interpolate(seam.value, [0, 1, 2], [1, 1.4, 4]) },
    ],
  }));

  const flashStyle = useAnimatedStyle(() => ({
    opacity: flash.value,
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: interpolate(shimmer.value, [0, 0.15, 0.85, 1], [0, isHighTier ? 0.42 : 0.25, isHighTier ? 0.32 : 0.18, 0]),
    transform: [{ translateX: interpolate(shimmer.value, [0, 1], [-80, cardWidth.value + 80]) }, { rotate: '22deg' }],
  }));

  const image = skin?.levels[0]?.displayIcon ?? skin?.displayIcon;
  const seamBorder = tierColor + '77';

  return (
    <Pressable
      onPress={revealed ? onOpen : onReveal}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (width > 0) cardWidth.set(width);
        if (height > 0) cardHeight.set(height);
      }}
      onPressIn={() => {
        pressScale.set(withTiming(0.96, { duration: 90 }));
      }}
      onPressOut={() => {
        pressScale.set(withTiming(1, { duration: 140 }));
      }}
      style={styles.wrapper}>
      <Animated.View
        style={[styles.cardShell, { borderColor: tierColor, backgroundColor: tierColor + '18' }, shellStyle]}>
        {/* Front face (revealed skin underneath the 4-corner shutter) */}
        <Animated.View
          renderToHardwareTextureAndroid
          style={[styles.front, frontStyle]}
          pointerEvents={revealed ? 'auto' : 'none'}>
          <View style={styles.header}>
            <View style={styles.discount}>
              <Text style={styles.discountText} maxFontSizeMultiplier={1.2}>
                -{discountPercent}%
              </Text>
            </View>
            <WishlistButton skinLevelUuid={skinLevelUuid} size={20} />
          </View>
          {image ? <Image source={image} style={styles.image} contentFit="contain" /> : <View style={styles.image} />}
          <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.2}>
            {skin?.displayName ?? t('Skin mới')}
          </Text>
          <CurrencyAmount currency="VP" amount={discountedPrice} strikeAmount={basePrice} size={14} />
          {balance !== undefined && <VpNeedLine price={discountedPrice} balance={balance} />}
          {note ? (
            <Text style={styles.note} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {note}
            </Text>
          ) : null}
        </Animated.View>

        {/* Reveal glow flash & diagonal shimmer sweep */}
        <Animated.View
          style={[StyleSheet.absoluteFill, { backgroundColor: tierColor }, flashStyle]}
          pointerEvents="none"
        />
        <Animated.View style={[styles.shimmer, { backgroundColor: '#FFFFFF' }, shimmerStyle]} pointerEvents="none" />

        {/* 4 quadrant shutter panels bursting diagonally to the 4 corners */}
        <Animated.View
          renderToHardwareTextureAndroid
          style={[styles.quad, styles.quadTL, { borderRightColor: seamBorder, borderBottomColor: seamBorder }, tlStyle]}
          pointerEvents="none">
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tierColor + '1A' }]} />
          <View style={[styles.corner, styles.cornerTL, { borderColor: tierColor }]} />
        </Animated.View>
        <Animated.View
          renderToHardwareTextureAndroid
          style={[styles.quad, styles.quadTR, { borderLeftColor: seamBorder, borderBottomColor: seamBorder }, trStyle]}
          pointerEvents="none">
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tierColor + '1A' }]} />
          <View style={[styles.corner, styles.cornerTR, { borderColor: tierColor }]} />
        </Animated.View>
        <Animated.View
          renderToHardwareTextureAndroid
          style={[styles.quad, styles.quadBL, { borderRightColor: seamBorder, borderTopColor: seamBorder }, blStyle]}
          pointerEvents="none">
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tierColor + '1A' }]} />
          <View style={[styles.corner, styles.cornerBL, { borderColor: tierColor }]} />
        </Animated.View>
        <Animated.View
          renderToHardwareTextureAndroid
          style={[styles.quad, styles.quadBR, { borderLeftColor: seamBorder, borderTopColor: seamBorder }, brStyle]}
          pointerEvents="none">
          <View style={[StyleSheet.absoluteFill, { backgroundColor: tierColor + '1A' }]} />
          <View style={[styles.corner, styles.cornerBR, { borderColor: tierColor }]} />
        </Animated.View>

        {/* Center emblem & label sitting over the closed quadrants */}
        <Animated.View style={[styles.coverContent, coverContentStyle]} pointerEvents="none">
          <View style={[styles.emblemRing, { borderColor: tierColor + '88', backgroundColor: Colors.background + 'CC' }]}>
            <Text style={[styles.backMark, { color: tierColor }]} maxFontSizeMultiplier={1.1}>
              {tierEmblem(tier?.rank)}
            </Text>
          </View>
          {tier ? (
            <Text style={[styles.tierLabel, { color: tierColor }]} maxFontSizeMultiplier={1.2}>
              {tier.name.toUpperCase()}
            </Text>
          ) : null}
          <Text style={styles.backHint} maxFontSizeMultiplier={1.2}>
            {t('NHẤN ĐỂ LẬT')}
          </Text>
        </Animated.View>

        {/* Crosshair (+) light beams igniting along the center seams */}
        <Animated.View style={[styles.seamVWrap, seamVStyle]} pointerEvents="none">
          <View style={[styles.seamGlow, { backgroundColor: tierColor }]} />
          <View style={styles.seamVCore} />
        </Animated.View>
        <Animated.View style={[styles.seamHWrap, seamHStyle]} pointerEvents="none">
          <View style={[styles.seamGlow, { backgroundColor: tierColor }]} />
          <View style={styles.seamHCore} />
        </Animated.View>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: { flex: 1, height: 272 },
  cardShell: {
    flex: 1,
    borderRadius: Radius.md,
    borderWidth: 1.5,
    overflow: 'hidden',
  },
  front: {
    flex: 1,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  quad: {
    position: 'absolute',
    backgroundColor: Colors.surfaceAlt,
  },
  quadTL: {
    top: 0,
    left: 0,
    right: '50%',
    bottom: '50%',
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  quadTR: {
    top: 0,
    left: '50%',
    right: 0,
    bottom: '50%',
    borderLeftWidth: 1,
    borderBottomWidth: 1,
  },
  quadBL: {
    top: '50%',
    left: 0,
    right: '50%',
    bottom: 0,
    borderRightWidth: 1,
    borderTopWidth: 1,
  },
  quadBR: {
    top: '50%',
    left: '50%',
    right: 0,
    bottom: 0,
    borderLeftWidth: 1,
    borderTopWidth: 1,
  },
  coverContent: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  corner: {
    position: 'absolute',
    width: 14,
    height: 14,
  },
  cornerTL: {
    top: 8,
    left: 8,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderTopLeftRadius: 3,
  },
  cornerTR: {
    top: 8,
    right: 8,
    borderTopWidth: 2,
    borderRightWidth: 2,
    borderTopRightRadius: 3,
  },
  cornerBL: {
    bottom: 8,
    left: 8,
    borderBottomWidth: 2,
    borderLeftWidth: 2,
    borderBottomLeftRadius: 3,
  },
  cornerBR: {
    bottom: 8,
    right: 8,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderBottomRightRadius: 3,
  },
  emblemRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  backMark: { fontSize: 36, fontWeight: '900' },
  tierLabel: { fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  backHint: { color: Colors.textMuted, fontSize: 10, fontWeight: '800', letterSpacing: 1.8 },
  seamVWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 10,
    marginLeft: -5,
    alignItems: 'center',
  },
  seamHWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: '50%',
    height: 10,
    marginTop: -5,
    justifyContent: 'center',
  },
  seamGlow: {
    ...StyleSheet.absoluteFill,
    opacity: 0.75,
  },
  seamVCore: {
    width: 3,
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  seamHCore: {
    height: 3,
    width: '100%',
    backgroundColor: '#FFFFFF',
  },
  note: { color: Colors.textMuted, fontSize: 10, fontWeight: '700' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  discount: { backgroundColor: Colors.accent, paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm },
  discountText: { color: Colors.white, fontWeight: '900', fontSize: 13 },
  image: { width: '100%', height: 70 },
  name: { color: Colors.text, fontSize: 13, fontWeight: '800', flex: 1 },
  shimmer: {
    position: 'absolute',
    top: -60,
    bottom: -60,
    width: 56,
  },
});
