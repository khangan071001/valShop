import { memo, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import type { ShopSnapshot } from '@/services/shopHistory';

/** Days of the week, starting on Monday (the familiar calendar layout in Vietnam). */
const WEEK_HEADER = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];

/** 7 columns: round down slightly so the total doesn't exceed 100% (otherwise the last cell wraps to a new line). */
const COL = '14.28%';

const pad = (n: number) => String(n).padStart(2, '0');
const dateKey = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
/** Absolute month number for compact month comparison / arithmetic (year × 12 + month). */
const monthIndex = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

interface Props {
  snapshots: Record<string, ShopSnapshot>;
  wishlist: Set<string>;
  today: string;
  selected: string;
  onSelect: (date: string) => void;
}

/**
 * Monthly calendar of shop history: days with data are highlighted, days with a Wishlist skin get a ♥ dot.
 * Dates follow Riot's shop reset time (UTC), matching the history storage keys.
 */
function ShopCalendarBase({ snapshots, wishlist, today, selected, onSelect }: Props) {
  const t = useT();
  const dates = useMemo(() => Object.keys(snapshots).sort(), [snapshots]);
  const minMonth = dates.length ? monthIndex(dates[0]) : monthIndex(today);
  const maxMonth = monthIndex(today);
  const [month, setMonth] = useState(() => monthIndex(selected));

  const year = Math.floor(month / 12);
  const mon = month % 12;

  const cells = useMemo(() => {
    const daysInMonth = new Date(Date.UTC(year, mon + 1, 0)).getUTCDate();
    // getUTCDay: 0 = Sunday → shift to 0 = Monday.
    const lead = (new Date(Date.UTC(year, mon, 1)).getUTCDay() + 6) % 7;
    const list: (string | null)[] = Array.from({ length: lead }, () => null);
    for (let d = 1; d <= daysInMonth; d++) list.push(dateKey(year, mon, d));
    while (list.length % 7) list.push(null);
    return list;
  }, [year, mon]);

  const recorded = cells.filter((c) => c && snapshots[c]).length;

  return (
    <View style={styles.card}>
      <View style={styles.nav}>
        <Pressable
          onPress={() => setMonth((m) => m - 1)}
          disabled={month <= minMonth}
          hitSlop={12}
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
          <Text style={[styles.arrowText, month <= minMonth && styles.disabled]}>‹</Text>
        </Pressable>
        <View style={styles.titleBlock}>
          <Text style={styles.title}>{t('Tháng {m}/{y}', { m: mon + 1, y: year })}</Text>
          <Text style={styles.caption}>{t('{n} ngày đã lưu', { n: recorded })}</Text>
        </View>
        <Pressable
          onPress={() => setMonth((m) => m + 1)}
          disabled={month >= maxMonth}
          hitSlop={12}
          style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
          <Text style={[styles.arrowText, month >= maxMonth && styles.disabled]}>›</Text>
        </Pressable>
      </View>

      <View style={styles.grid}>
        {WEEK_HEADER.map((w) => (
          <Text key={w} style={styles.weekday}>
            {t(w)}
          </Text>
        ))}
        {cells.map((date, i) => {
          if (!date) return <View key={`e${i}`} style={styles.cell} />;
          const snap = snapshots[date];
          const isSelected = date === selected;
          const isToday = date === today;
          const future = date > today;
          const wished = !!snap?.offers.some((o) => wishlist.has(o.levelUuid));
          return (
            <Pressable
              key={date}
              disabled={future}
              onPress={() => onSelect(date)}
              style={styles.cell}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected, disabled: future }}>
              <View
                style={[
                  styles.day,
                  snap && styles.dayRecorded,
                  isToday && styles.dayToday,
                  isSelected && styles.daySelected,
                ]}>
                <Text
                  style={[
                    styles.dayText,
                    !snap && styles.dayEmpty,
                    future && styles.disabled,
                    isToday && styles.dayTodayText,
                    isSelected && styles.daySelectedText,
                  ]}>
                  {Number(date.slice(8))}
                </Text>
                {wished ? (
                  <Text style={[styles.heart, isSelected && styles.daySelectedText]}>♥</Text>
                ) : snap ? (
                  <View style={[styles.dot, isSelected && styles.dotSelected]} />
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={styles.dot} />
          <Text style={styles.caption}>{t('Có lưu shop')}</Text>
        </View>
        <View style={styles.legendItem}>
          <Text style={styles.heart}>♥</Text>
          <Text style={styles.caption}>{t('Có skin Wishlist')}</Text>
        </View>
      </View>
    </View>
  );
}

export const ShopCalendar = memo(ShopCalendarBase);

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  arrow: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  arrowText: { color: Colors.text, fontSize: 28, fontWeight: '700', lineHeight: 30 },
  pressed: { opacity: 0.6 },
  disabled: { color: Colors.textDim, opacity: 0.4 },
  titleBlock: { alignItems: 'center', gap: 2 },
  title: { ...Type.subtitle },
  caption: { ...Type.caption, fontSize: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekday: {
    width: COL,
    textAlign: 'center',
    color: Colors.textMuted,
    fontSize: 11,
    fontWeight: '800',
    paddingVertical: Spacing.xs,
  },
  cell: { width: COL, aspectRatio: 1, padding: 3 },
  day: { flex: 1, borderRadius: Radius.sm, alignItems: 'center', justifyContent: 'center', gap: 2 },
  dayRecorded: { backgroundColor: Colors.surfaceAlt },
  dayToday: { borderWidth: 1, borderColor: Colors.accent },
  daySelected: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  dayText: { color: Colors.text, fontSize: 14, fontWeight: '800', fontVariant: ['tabular-nums'] },
  dayEmpty: { color: Colors.textDim, fontWeight: '600' },
  dayTodayText: { color: Colors.accent },
  daySelectedText: { color: Colors.white },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: Colors.owned },
  dotSelected: { backgroundColor: Colors.white },
  heart: { color: Colors.accent, fontSize: 9, lineHeight: 10 },
  legend: { flexDirection: 'row', justifyContent: 'center', gap: Spacing.lg },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
