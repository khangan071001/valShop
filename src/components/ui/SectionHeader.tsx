import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Type } from '@/constants/theme';

/** Tiêu đề mục: nhãn in hoa giãn chữ bên trái, nội dung tùy chọn bên phải. */
export function SectionHeader({ label, right }: { label: string; right?: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={Type.label} numberOfLines={1}>
        {label}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
});
