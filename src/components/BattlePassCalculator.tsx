import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { ProUpsell } from '@/components/ProUpsell';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useProStore } from '@/services/pro';

/**
 * XP trung bình mỗi trận theo chế độ — CHỈ LÀ ƯỚC TÍNH (Riot không trả XP từng trận qua API).
 * Người dùng chọn mức gần với thực tế của mình (xem màn tổng kết XP sau trận trong game).
 */
const PRESETS: { label: string; xp: number }[] = [
  { label: 'Thường / Cạnh tranh', xp: 4000 },
  { label: 'Siêu Tốc', xp: 1500 },
  { label: 'Đấu Tử Chiến', xp: 900 },
];

const DAY_MS = 86_400_000;

interface Props {
  levelXp: number[];
  level: number;
  /** XP đã có trong cấp hiện tại. */
  progress: number;
  /** Unix ms lúc Act kết thúc (null nếu không biết). */
  endsAt: number | null;
  /** XP còn nhận được từ nhiệm vụ tuần đang mở chưa xong. */
  pendingWeeklyXp: number;
}

/** "Máy tính Battle Pass" (Pro): còn bao nhiêu XP, mỗi ngày cần bao nhiêu, ước tính số trận/ngày để kịp full. */
export function BattlePassCalculator({ levelXp, level, progress, endsAt, pendingWeeklyXp }: Props) {
  const t = useT();
  const locale = useLocale();
  const isPro = useProStore((s) => s.isPro);
  const [preset, setPreset] = useState(0);
  const fmt = (n: number) => Math.round(n).toLocaleString(locale);

  if (!isPro) {
    return (
      <ProUpsell
        compact
        title={t('Máy tính Battle Pass')}
        body={t('Mỗi ngày cần bao nhiêu XP và khoảng mấy trận để kịp hoàn thành Battle Pass trước khi hết Act — có trong gói Pro.')}
      />
    );
  }

  const maxLevel = levelXp.length;
  if (level >= maxLevel) return null;

  const remaining = Math.max(0, levelXp.slice(level).reduce((s, x) => s + x, 0) - progress);
  // Nhiệm vụ tuần đang mở đem lại XP "miễn phí" khi chơi — trừ ra để ra phần còn phải cày bằng trận.
  const afterMissions = Math.max(0, remaining - pendingWeeklyXp);
  // eslint-disable-next-line react-hooks/purity -- số ngày còn lại phải tính theo thời điểm hiện tại
  const daysLeft = endsAt ? Math.max(0, Math.ceil((endsAt - Date.now()) / DAY_MS)) : null;
  const perDay = daysLeft ? afterMissions / daysLeft : null;
  const xpPerMatch = PRESETS[preset].xp;
  const matchesPerDay = perDay !== null ? perDay / xpPerMatch : null;
  const totalMatches = Math.ceil(afterMissions / xpPerMatch);

  return (
    <View style={styles.card}>
      <Text style={styles.section}>{t('🧮 MÁY TÍNH BATTLE PASS')}</Text>

      <View style={styles.tiles}>
        <View style={styles.tile}>
          <Text style={styles.value}>{fmt(remaining)}</Text>
          <Text style={styles.caption}>{t('XP còn lại')}</Text>
        </View>
        <View style={styles.tile}>
          <Text style={styles.value}>{daysLeft ?? '—'}</Text>
          <Text style={styles.caption}>{t('ngày còn lại')}</Text>
        </View>
        <View style={styles.tile}>
          <Text style={[styles.value, styles.accent]}>{perDay !== null ? fmt(perDay) : '—'}</Text>
          <Text style={styles.caption}>{t('XP/ngày cần')}</Text>
        </View>
      </View>

      {pendingWeeklyXp > 0 && (
        <Text style={styles.note}>
          {t('Đã trừ {xp} XP từ nhiệm vụ tuần đang mở chưa xong.', { xp: fmt(pendingWeeklyXp) })}
        </Text>
      )}

      <Text style={styles.label}>{t('Bạn hay chơi chế độ nào?')}</Text>
      <View style={styles.chips}>
        {PRESETS.map((p, i) => (
          <Pressable key={p.label} onPress={() => setPreset(i)} style={[styles.chip, preset === i && styles.chipActive]}>
            <Text style={[styles.chipText, preset === i && styles.chipTextActive]}>{t(p.label)}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.result}>
        {daysLeft === 0 ? (
          <Text style={styles.resultText}>{t('Act sắp kết thúc — không kịp nữa rồi.')}</Text>
        ) : matchesPerDay !== null ? (
          <Text style={styles.resultText}>
            {t('≈ {n} trận/ngày (tổng ≈ {total} trận) để kịp hoàn thành', {
              n: matchesPerDay < 1 ? matchesPerDay.toFixed(1) : String(Math.ceil(matchesPerDay)),
              total: fmt(totalMatches),
            })}
          </Text>
        ) : (
          <Text style={styles.resultText}>{t('≈ {total} trận để hoàn thành', { total: fmt(totalMatches) })}</Text>
        )}
      </View>
      <Text style={styles.note}>
        {t('Ước tính với ~{xp} XP/trận. Riot không công bố XP từng trận qua API — xem màn tổng kết XP sau trận để biết mức thực tế của bạn.', {
          xp: fmt(xpPerMatch),
        })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  section: { ...Type.label },
  tiles: { flexDirection: 'row', gap: Spacing.sm },
  tile: { flex: 1, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, paddingVertical: Spacing.sm, alignItems: 'center' },
  value: { ...Type.number, fontSize: 20 },
  accent: { color: Colors.accent },
  caption: { ...Type.caption, fontSize: 11 },
  label: { color: Colors.text, fontWeight: '700', fontSize: 13, marginTop: Spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontWeight: '700', fontSize: 12 },
  chipTextActive: { color: Colors.accent },
  result: { backgroundColor: Colors.accentMuted, borderRadius: Radius.sm, padding: Spacing.sm },
  resultText: { color: Colors.text, fontWeight: '800', fontSize: 14 },
  note: { ...Type.caption, fontSize: 11, lineHeight: 16 },
});
