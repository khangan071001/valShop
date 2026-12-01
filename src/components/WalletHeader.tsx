import { StyleSheet, View } from 'react-native';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { Skeleton } from '@/components/ui/Skeleton';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useWallet } from '@/services/riotQueries';

/** Thanh số dư VP / Radianite / Kingdom Credits. */
export function WalletHeader() {
  const { data, isPending } = useWallet();

  return (
    <View style={styles.bar}>
      {isPending ? (
        <Skeleton height={18} width="80%" radius={4} />
      ) : (
        <>
          <CurrencyAmount currency="VP" amount={data?.VP} size={15} />
          <View style={styles.sep} />
          <CurrencyAmount currency="RP" amount={data?.RP} size={15} />
          <View style={styles.sep} />
          <CurrencyAmount currency="KC" amount={data?.KC} size={15} />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingVertical: Spacing.sm + 2,
    paddingHorizontal: Spacing.md,
    minHeight: 40,
  },
  sep: { width: 1, height: 16, backgroundColor: Colors.border },
});
