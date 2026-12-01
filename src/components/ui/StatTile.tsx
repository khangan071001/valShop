import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';

interface Props {
  label: string;
  value: string;
  /** Màu số (vd. xanh khi tốt, đỏ khi kém). Mặc định trắng ngà. */
  color?: string;
  /** Dòng phụ nhỏ dưới nhãn. */
  hint?: string;
}

/** Thẻ số lớn + nhãn nhỏ, dùng cho thống kê (tỉ lệ thắng, K/D, số trận...). */
export function StatTile({ label, value, color, hint }: Props) {
  return (
    <View style={styles.tile}>
      <Text style={[styles.value, color ? { color } : null]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      <Text style={styles.label} numberOfLines={1}>
        {label}
      </Text>
      {hint ? (
        <Text style={styles.hint} numberOfLines={1}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  tile: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.sm,
    alignItems: 'center',
    gap: 2,
  },
  value: { ...Type.number, fontSize: 24 },
  label: { ...Type.label, fontSize: 11, letterSpacing: 1.5 },
  hint: { ...Type.caption, fontSize: 11 },
});
