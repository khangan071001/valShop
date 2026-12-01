import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';

/** Trạng thái lỗi thống nhất: biểu tượng, thông điệp và nút thử lại. */
export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useT();
  return (
    <View style={styles.box}>
      <Text style={styles.icon}>⚠</Text>
      <Text style={styles.message}>{message}</Text>
      {onRetry && (
        <Pressable style={({ pressed }) => [styles.button, pressed && styles.pressed]} onPress={onRetry}>
          <Text style={styles.buttonText}>{t('THỬ LẠI')}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Trạng thái trống thống nhất: biểu tượng, tiêu đề, mô tả và hành động (tùy chọn). */
export function EmptyState({
  icon = '◇',
  title,
  body,
  action,
}: {
  icon?: string;
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <View style={styles.box}>
      <Text style={styles.emptyIcon}>{icon}</Text>
      <Text style={styles.title}>{title}</Text>
      {body ? <Text style={styles.message}>{body}</Text> : null}
      {action}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xxl, paddingHorizontal: Spacing.xl },
  icon: { color: Colors.accent, fontSize: 36 },
  emptyIcon: { color: Colors.textDim, fontSize: 44 },
  title: { ...Type.subtitle, textAlign: 'center' },
  message: { ...Type.caption, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  button: {
    borderWidth: 1,
    borderColor: Colors.accent,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm + 2,
  },
  pressed: { opacity: 0.7 },
  buttonText: { color: Colors.accent, fontWeight: '900', letterSpacing: 1.5 },
});
