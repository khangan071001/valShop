import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { cheapestTopUp } from '@/constants/vpPacks';
import { useLocale, useT } from '@/i18n';

const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/**
 * Small line next to a skin's price (right-aligned): enough (green) or the VP still missing + the cheapest ZaloPay top-up (red).
 */
export function VpNeedLine({ price, balance }: { price: number; balance: number }) {
  const t = useT();
  const locale = useLocale();
  if (balance >= price) return <Text style={[styles.line, styles.good]}>{t('✓ Đủ tiền mua')}</Text>;
  const short = price - balance;
  return (
    <View style={styles.need}>
      <Text style={[styles.line, styles.bad]}>{t('Thiếu {n} VP', { n: short.toLocaleString(locale) })}</Text>
      <Text style={[styles.line, styles.bad]}>{t('Nạp {money}', { money: vnd(cheapestTopUp(short)?.vnd ?? 0) })}</Text>
    </View>
  );
}

interface SummaryProps {
  balance: number;
  /** Total VP price of all skins on sale. */
  total: number;
  count: number;
  /** Total VP saved (Night Market). */
  savings?: number;
}

/** "VP CALC" box: balance, total, enough/short, and the cheapest ZaloPay top-up to buy everything. */
export function VpSummary({ balance, total, count, savings }: SummaryProps) {
  const t = useT();
  const locale = useLocale();
  const fmt = (n: number) => n.toLocaleString(locale);
  const topUp = cheapestTopUp(total - balance);

  return (
    <View style={styles.card}>
      <Text style={styles.title}>{t('TÍNH VP')}</Text>
      <View style={styles.row}>
        <Text style={styles.label}>{t('Đang có')}</Text>
        <Text style={styles.value}>{fmt(balance)} VP</Text>
      </View>
      <View style={styles.row}>
        <Text style={styles.label}>{t('Mua cả {n} skin', { n: count })}</Text>
        <Text style={styles.value}>{fmt(total)} VP</Text>
      </View>
      {savings ? (
        <View style={styles.row}>
          <Text style={styles.label}>{t('Tiết kiệm được')}</Text>
          <Text style={[styles.value, styles.good]}>{fmt(savings)} VP</Text>
        </View>
      ) : null}
      <View style={[styles.row, styles.total]}>
        {balance >= total ? (
          <>
            <Text style={[styles.label, styles.good]}>{t('✓ Đủ tiền mua cả {n} skin · dư', { n: count })}</Text>
            <Text style={[styles.value, styles.good]}>{fmt(balance - total)} VP</Text>
          </>
        ) : (
          <>
            <Text style={[styles.label, styles.bad]}>{t('Còn thiếu')}</Text>
            <Text style={[styles.value, styles.bad]}>{fmt(total - balance)} VP</Text>
          </>
        )}
      </View>
      {topUp && (
        <View style={styles.topUp}>
          <View style={styles.row}>
            <Text style={styles.label}>{t('Nạp qua ZaloPay')}</Text>
            <Text style={[styles.value, styles.money]}>{vnd(topUp.vnd)}</Text>
          </View>
          <Text style={styles.packs}>
            {topUp.packs.map((p) => `${fmt(p.vp)} VP${p.count > 1 ? ` ×${p.count}` : ''}`).join(' + ')}
            {t(' → nhận {n} VP', { n: fmt(topUp.vp) })}
          </Text>
          <Text style={styles.note}>{t('Theo bảng giá gói ZaloPay của VNG (01/12/2026).')}</Text>
        </View>
      )}
    </View>
  );
}

/**
 * Summary line at the top of the shop list: how many skins the current balance can buy (cheapest first),
 * how much to top up to buy them all, and which Wishlist skins are on sale.
 */
export function TodayVerdict({ balance, prices, wished }: { balance: number; prices: number[]; wished: string[] }) {
  const t = useT();
  const valid = prices.filter((p) => p > 0);
  if (valid.length === 0) return null;
  const sorted = [...valid].sort((a, b) => a - b);
  let spent = 0;
  let affordable = 0;
  for (const p of sorted) {
    if (spent + p > balance) break;
    spent += p;
    affordable++;
  }
  const total = sorted.reduce((s, p) => s + p, 0);
  const all = affordable === sorted.length;

  let headline: string;
  if (all) headline = t('✓ Ví đủ mua cả {n} skin hôm nay', { n: sorted.length });
  else if (affordable === 0)
    headline = t('Chưa đủ mua skin nào · skin rẻ nhất cần nạp {money}', {
      money: vnd(cheapestTopUp(sorted[0] - balance)?.vnd ?? 0),
    });
  else
    headline = t('Mua được {n}/{total} skin · nạp thêm {money} để mua cả {total}', {
      n: affordable,
      total: sorted.length,
      money: vnd(cheapestTopUp(total - balance)?.vnd ?? 0),
    });

  return (
    <View style={[styles.verdict, all && styles.verdictGood]}>
      {wished.length > 0 && (
        <Text style={styles.verdictWish} numberOfLines={2}>
          {t('❤ Skin yêu thích đang bán: {names}', { names: wished.join(', ') })}
        </Text>
      )}
      <Text style={[styles.verdictText, all && styles.good]}>{headline}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  verdict: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 4,
  },
  verdictGood: { borderColor: Colors.win + '88' },
  verdictWish: { color: Colors.accent, fontWeight: '800', fontSize: 13 },
  verdictText: { color: Colors.text, fontWeight: '700', fontSize: 13, lineHeight: 18 },
  need: { alignItems: 'flex-end' },
  line: { fontSize: 12, fontWeight: '700', textAlign: 'right', alignSelf: 'flex-end' },
  good: { color: Colors.win },
  bad: { color: Colors.loss },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  title: { ...Type.label },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  total: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm },
  label: { ...Type.body, fontSize: 14, flexShrink: 1 },
  value: { ...Type.number, fontSize: 16, color: Colors.text },
  topUp: { gap: 2, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, padding: Spacing.sm },
  money: { color: Colors.accent },
  packs: { ...Type.caption, color: Colors.text },
  note: { ...Type.caption, fontSize: 11, color: Colors.textDim },
});
