import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';

interface Props {
  title: string;
  description: string;
  phase: number;
}

/** Clean placeholder screen for features coming in a later Phase. */
export function ComingSoon({ title, description, phase }: Props) {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.badge}>
          <Text style={styles.badgeText}>PHASE {phase}</Text>
        </View>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xxl, gap: Spacing.md },
  badge: {
    borderWidth: 1,
    borderColor: Colors.accent,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
  },
  badgeText: { color: Colors.accent, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  title: { color: Colors.text, fontSize: 28, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1 },
  description: { color: Colors.textMuted, fontSize: 15, textAlign: 'center', lineHeight: 22 },
});
