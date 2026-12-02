import { Image } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { getTierMeta, type CurrencyKey } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import type { ItemDisplay } from '@/types/valorant';

const KIND_LABEL: Record<ItemDisplay['kind'], string> = {
  skin: 'Skin súng',
  buddy: 'Móc khóa',
  playercard: 'Thẻ người chơi',
  spray: 'Hình xịt',
  playertitle: 'Danh hiệu',
  unknown: 'Vật phẩm',
};

interface Props {
  item: ItemDisplay;
  price?: number;
  currency?: CurrencyKey;
  /** Ô nhỏ gọn dùng trong danh sách vật phẩm của Bundle. */
  compact?: boolean;
  /** Đã sở hữu vật phẩm này. */
  owned?: boolean;
}

/** Ô vật phẩm dùng cho Phụ kiện và nội dung Bundle. Skin có thể nhấn để mở Inspector. */
export function ItemTile({ item, price, currency = 'VP', compact, owned }: Props) {
  const t = useT();
  const tierColor = getTierMeta(item.contentTierUuid)?.color ?? Colors.border;
  const levelUuid = item.skinLevelUuid;
  const onPress = levelUuid
    ? () => router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })
    : undefined;

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.tile,
        compact && styles.compact,
        { borderColor: tierColor + '66' },
        pressed && { opacity: 0.8 },
      ]}>
      <View style={[styles.imageBox, compact && styles.imageBoxCompact]}>
        {item.image ? (
          <Image source={item.image} style={styles.image} contentFit="contain" transition={150} />
        ) : item.kind === 'unknown' ? (
          <Text style={styles.unknownMark}>?</Text>
        ) : (
          <Text style={styles.titleText} numberOfLines={2}>
            “{item.name}”
          </Text>
        )}
      </View>
      <Text style={styles.name} numberOfLines={2}>
        {item.name}
      </Text>
      {!compact && <Text style={styles.kind}>{t(KIND_LABEL[item.kind])}</Text>}
      {owned ? (
        <Text style={styles.owned}>{t('✓ ĐÃ CÓ')}</Text>
      ) : (
        price !== undefined && <CurrencyAmount currency={currency} amount={price} size={13} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.xs,
  },
  compact: { flex: 0, width: 120, padding: Spacing.sm },
  imageBox: { height: 90, alignItems: 'center', justifyContent: 'center' },
  imageBoxCompact: { height: 50 },
  image: { width: '100%', height: '100%' },
  titleText: { color: Colors.text, fontStyle: 'italic', fontWeight: '700', textAlign: 'center' },
  unknownMark: { color: Colors.textDim, fontSize: 32, fontWeight: '900' },
  name: { color: Colors.text, fontSize: 13, fontWeight: '700' },
  kind: { color: Colors.textMuted, fontSize: 11 },
  owned: { color: Colors.owned, fontSize: 12, fontWeight: '900' },
});
