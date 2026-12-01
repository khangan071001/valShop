import { Pressable, StyleSheet, Text } from 'react-native';

import { Colors } from '@/constants/theme';
import { useT } from '@/i18n';
import { useIsWishlisted, useWishlistStore } from '@/store/useWishlistStore';

interface Props {
  skinLevelUuid: string;
  size?: number;
}

export function WishlistButton({ skinLevelUuid, size = 22 }: Props) {
  const t = useT();
  const active = useIsWishlisted(skinLevelUuid);
  const toggle = useWishlistStore((s) => s.toggle);

  return (
    <Pressable
      onPress={() => toggle(skinLevelUuid)}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel={active ? t('Bỏ khỏi Wishlist') : t('Thêm vào Wishlist')}
      style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
      <Text style={[styles.icon, { fontSize: size, color: active ? Colors.accent : Colors.textMuted }]}>
        {active ? '♥' : '♡'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { padding: 2 },
  pressed: { opacity: 0.6, transform: [{ scale: 0.9 }] },
  icon: { lineHeight: undefined },
});
