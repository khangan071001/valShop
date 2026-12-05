import { Image } from 'expo-image';
import { StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';

import { CURRENCY, type CurrencyKey } from '@/constants/currencies';
import { Colors } from '@/constants/theme';
import { useLocale } from '@/i18n';

export const currencyIcon = (key: CurrencyKey) =>
  `https://media.valorant-api.com/currencies/${CURRENCY[key]}/displayicon.png`;

interface Props {
  currency: CurrencyKey;
  amount: number | undefined;
  size?: number;
  textStyle?: StyleProp<TextStyle>;
  /** Struck-through original price (Night Market). */
  strikeAmount?: number;
}

export function CurrencyAmount({ currency, amount, size = 14, textStyle, strikeAmount }: Props) {
  const locale = useLocale();
  return (
    <View style={styles.row}>
      <Image source={currencyIcon(currency)} style={{ width: size, height: size }} tintColor={Colors.text} />
      {strikeAmount !== undefined && (
        <Text style={[styles.strike, { fontSize: size * 0.85 }]}>{strikeAmount.toLocaleString(locale)}</Text>
      )}
      <Text style={[styles.text, { fontSize: size }, textStyle]}>
        {typeof amount === 'number' && Number.isFinite(amount) ? amount.toLocaleString(locale) : '—'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  text: { color: Colors.text, fontWeight: '800', fontVariant: ['tabular-nums'] },
  strike: { color: Colors.textDim, textDecorationLine: 'line-through', fontWeight: '600' },
});
