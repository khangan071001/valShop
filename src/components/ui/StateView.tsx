import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';

/** Unified error state: icon, message and retry button. */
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

/**
 * Small banner when refreshing fails but saved data is still available (offline, temporary Riot error):
 * keep the old content on screen instead of replacing it with an error screen.
 */
export function StaleBanner({ updatedAt, onRetry }: { updatedAt: number; onRetry?: () => void }) {
  const t = useT();
  const d = new Date(updatedAt);
  const time = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} ${d.getDate()}/${d.getMonth() + 1}`;
  return (
    <Pressable
      onPress={onRetry}
      disabled={!onRetry}
      style={({ pressed }) => [styles.stale, pressed && styles.pressed]}
      accessibilityRole="button">
      <Text style={styles.staleText}>
        {t('⚠ Không tải được dữ liệu mới — đang xem bản lưu lúc {time}', { time })}
        {onRetry ? t(' · Chạm để thử lại') : ''}
      </Text>
    </Pressable>
  );
}

/** Unified empty state: icon, title, description and an (optional) action. */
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
  stale: {
    backgroundColor: '#F5955B22',
    borderWidth: 1,
    borderColor: '#F5955B66',
    borderRadius: 6,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  staleText: { color: '#F5955B', fontSize: 12, fontWeight: '700', lineHeight: 17 },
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
