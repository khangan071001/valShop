import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLanguageStore, useT } from '@/i18n';
import { daysUntil, formatNewsDate, useNightMarketNews } from '@/services/riotNews';
import { shopDateKey } from '@/services/shopHistory';

/**
 * "Riot announced the Night Market" card on the Night Market tab (while closed): expected date + days remaining + article link.
 * Hidden when there's no announcement post, or the period in the post has already ended.
 */
export function NightMarketNewsCard() {
  const t = useT();
  const lang = useLanguageStore((s) => s.lang);
  const news = useNightMarketNews();
  const today = shopDateKey();
  if (!news) return null;

  const start = news.startsAt;
  const end = news.endsAt;
  // Period is over (past the end date, or no end date and the start date is more than 30 days ago) → stop showing.
  if (end !== null && daysUntil(end, today) < 0) return null;
  if (start !== null && end === null && daysUntil(start, today) < -30) return null;

  let when: string;
  if (start === null) when = t('Riot chưa ghi ngày mở cụ thể trong tiêu đề — xem bài viết để biết thêm.');
  else {
    const d = daysUntil(start, today);
    const date = formatNewsDate(start, lang);
    when =
      d > 1
        ? t('Dự kiến mở {date} · còn {n} ngày', { date, n: d })
        : d === 1
          ? t('Dự kiến mở ngày mai ({date})', { date })
          : t('Dự kiến mở {date} — có thể mở bất cứ lúc nào, kéo xuống để làm mới', { date });
    if (end !== null) when += ` · ${t('kết thúc {date}', { date: formatNewsDate(end, lang) })}`;
  }

  const open = () => {
    if (news.url) Linking.openURL(news.url).catch(() => undefined);
  };

  return (
    <Pressable
      onPress={open}
      disabled={!news.url}
      accessibilityRole={news.url ? 'link' : undefined}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
      <Text style={styles.kicker}>{t('📰 RIOT ĐÃ CÔNG BỐ CHỢ ĐÊM')}</Text>
      <Text style={styles.when}>{when}</Text>
      <Text style={styles.title} numberOfLines={2}>
        {news.title}
      </Text>
      <View style={styles.footer}>
        <Text style={styles.note}>{t('Theo trang tin chính thức playvalorant.com')}</Text>
        {news.url ? <Text style={styles.link}>{t('Đọc thông báo ›')}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: 'stretch',
    backgroundColor: Colors.accentMuted,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 6,
  },
  pressed: { opacity: 0.8 },
  kicker: { color: Colors.accent, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  when: { color: Colors.text, fontSize: 16, fontWeight: '900' },
  title: { color: Colors.textMuted, fontSize: 13 },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm, marginTop: 2 },
  note: { color: Colors.textDim, fontSize: 11, flexShrink: 1 },
  link: { color: Colors.accent, fontSize: 13, fontWeight: '800' },
});
