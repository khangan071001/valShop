import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';

interface Props {
  label: string;
  value: string;
  /** Number color (e.g. green when good, red when bad). Defaults to ivory white. */
  color?: string;
  /** Small secondary line below the label. */
  hint?: string;
}

/** Big number + small label tile, used for stats (win rate, K/D, match count...). */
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
