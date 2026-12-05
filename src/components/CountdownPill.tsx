import { StyleSheet, Text, View } from 'react-native';

import { CountdownTimer } from '@/components/CountdownTimer';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';

interface Props {
  label: string;
  /** Small caption under the label, e.g. "Refreshes in". */
  caption: string;
  endAt: number;
  onExpire?: () => void;
}

/** Prominent countdown pill (light red background, large digits). Only the digits re-render every second. */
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
    // Solid color = accentMuted (20% red) over the app background. No alpha colors: when capturing an image (view-shot)
    // Android renders the semi-transparent background as solid red and hides the clock.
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
