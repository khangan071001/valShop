import { router } from 'expo-router';
import { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProBadge } from '@/components/ProUpsell';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useProStore } from '@/services/pro';
import { MIN_HISTORY_FOR_PERCENTILE, type ShopScore } from '@/services/shopScore';

const PART_LABEL = {
  value: 'Giá trị so với shop trước',
  tier: 'Skin Exclusive / Ultra',
  wish: 'Có skin yêu thích',
  rare: 'Skin hiếm gặp',
} as const;

function scoreColor(score: number) {
  if (score >= 7) return Colors.win;
  if (score >= 4) return '#F5B83D';
  return Colors.textMuted;
}

/** "Today's shop score" card (Pro): a just-for-fun 0–10 score; tap to see how it's calculated. */
function ShopScoreCardBase({ result }: { result: ShopScore }) {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const [open, setOpen] = useState(false);

  if (!isPro) {
    return (
      <Pressable onPress={() => router.push('/pro')} style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}>
        <Text style={styles.title}>{t('⭐ Điểm shop hôm nay')}</Text>
        <ProBadge />
      </Pressable>
    );
  }

  const color = scoreColor(result.score);
  return (
    <Pressable onPress={() => setOpen((o) => !o)} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <View style={styles.row}>
        <Text style={styles.title}>{t('⭐ Điểm shop hôm nay')}</Text>
        <Text style={[styles.score, { color }]}>
          {result.score.toFixed(1)}
          <Text style={styles.max}>/10</Text>
        </Text>
      </View>
      <Text style={styles.sub}>
        {result.percentile !== null
          ? t('Đắt giá hơn {p}% shop trước của bạn', { p: result.percentile })
          : t('Lưu thêm lịch sử ({n} ngày) để so với shop trước của bạn', { n: MIN_HISTORY_FOR_PERCENTILE })}
        {open ? '' : t(' · chạm để xem cách tính')}
      </Text>
      {open && (
        <View style={styles.parts}>
          {result.parts.map((p) => (
            <View key={p.key} style={styles.partRow}>
              <Text style={styles.partLabel}>{t(PART_LABEL[p.key])}</Text>
              <Text style={styles.partPts}>
                {p.points.toFixed(1)} / {p.max}
              </Text>
            </View>
          ))}
          <Text style={styles.note}>{t('Điểm cho vui, dựa trên lịch sử shop của bạn — không phải xác suất hay dự đoán.')}</Text>
        </View>
      )}
    </Pressable>
  );
}

export const ShopScoreCard = memo(ShopScoreCardBase);

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    gap: 4,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  title: { color: Colors.text, fontWeight: '800', fontSize: 14 },
  score: { fontSize: 22, fontWeight: '900', fontVariant: ['tabular-nums'] },
  max: { fontSize: 13, color: Colors.textMuted },
  sub: { color: Colors.textMuted, fontSize: 12 },
  parts: { gap: 4, marginTop: Spacing.xs },
  partRow: { flexDirection: 'row', justifyContent: 'space-between' },
  partLabel: { color: Colors.text, fontSize: 13 },
  partPts: { color: Colors.text, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  note: { color: Colors.textDim, fontSize: 11, marginTop: 2 },
  pressed: { opacity: 0.85 },
});
