import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Type } from '@/constants/theme';

/** Section header: letter-spaced uppercase label on the left, optional content on the right. */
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
