import { StyleSheet, Text, View } from 'react-native';

import { CountdownTimer } from '@/components/CountdownTimer';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';

interface Props {
  label: string;
  /** Chú thích nhỏ dưới nhãn, ví dụ "Làm mới sau". */
  caption: string;
  endAt: number;
  onExpire?: () => void;
}

/** Thanh đếm ngược nổi bật (nền đỏ nhạt, số lớn). Chỉ phần chữ số vẽ lại mỗi giây. */
export function CountdownPill({ label, caption, endAt, onExpire }: Props) {
  return (
    <View style={styles.pill}>
      <View style={styles.left}>
        <Text style={styles.label} numberOfLines={1}>
          {label}
        </Text>
        <Text style={styles.caption}>{caption}</Text>
      </View>
      <CountdownTimer endAt={endAt} onExpire={onExpire} style={styles.time} />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    // Màu đặc = accentMuted (đỏ 20%) phủ trên nền app. Không dùng màu có alpha: khi chụp ảnh (view-shot)
    // Android vẽ nền bán trong suốt thành đỏ đặc và che mất đồng hồ.
    backgroundColor: Colors.accentMutedSolid,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
  },
  left: { flexShrink: 1, gap: 2 },
  label: { ...Type.label, color: Colors.text },
  caption: { ...Type.caption, fontSize: 12 },
  time: { ...Type.number, fontSize: 24, color: Colors.accent },
});
