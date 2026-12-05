import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';

export const PRO_GOLD = '#FAD663';

/** Small "PRO" badge placed next to paid features. */
export function ProBadge() {
  return (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>PRO</Text>
    </View>
  );
}

/** Feature lock card: explains the benefits and leads to the upgrade screen. */
export function ProUpsell({ title, body, compact }: { title: string; body: string; compact?: boolean }) {
  const t = useT();
  return (
    <View style={[styles.card, compact && styles.compact]}>
      <View style={styles.head}>
        <Text style={styles.lock}>🔒</Text>
        <Text style={styles.title}>{title}</Text>
        <ProBadge />
      </View>
      <Text style={styles.body}>{body}</Text>
      <Pressable
        onPress={() => router.push('/pro')}
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        accessibilityRole="button">
        <Text style={styles.buttonText}>{t('XEM GÓI PRO')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { backgroundColor: PRO_GOLD, borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 1 },
  badgeText: { color: Colors.background, fontSize: 10, fontWeight: '900', letterSpacing: 1 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: PRO_GOLD + '66',
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  compact: { padding: Spacing.md },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  lock: { fontSize: 16 },
  title: { ...Type.subtitle, flexShrink: 1 },
  body: { ...Type.caption, fontSize: 13, lineHeight: 19 },
  button: {
    alignSelf: 'flex-start',
    backgroundColor: PRO_GOLD,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    marginTop: Spacing.xs,
  },
  buttonText: { color: Colors.background, fontWeight: '900', letterSpacing: 1 },
  pressed: { opacity: 0.8 },
});
