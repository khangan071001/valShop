import { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppearanceStats } from '@/services/appearanceStats';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useStreak } from '@/services/streak';
import { useWishlistStore } from '@/store/useWishlistStore';

interface Achievement {
  id: string;
  icon: string;
  title: string;
  /** Current progress / target. */
  have: number;
  need: number;
}

function AchievementChip({ a }: { a: Achievement }) {
  const t = useT();
  const done = a.have >= a.need;
  return (
    <View style={[styles.chip, done && styles.chipDone]}>
      <Text style={[styles.chipIcon, !done && styles.locked]}>{a.icon}</Text>
      <Text style={[styles.chipTitle, !done && styles.lockedText]} numberOfLines={2}>
        {t(a.title)}
      </Text>
      <Text style={styles.chipProgress}>{done ? '✓' : `${Math.min(a.have, a.need)}/${a.need}`}</Text>
    </View>
  );
}

/** "Streak" card in Profile: consecutive days the app was opened + achievements computed from on-device data. */
function StreakCardBase() {
  const t = useT();
  const streak = useStreak();
  const stats = useAppearanceStats();
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const { data: index } = useAssetIndex();
  const owned = useOwnedItems();

  const achievements = useMemo<Achievement[]>(() => {
    const wishSeen = wishlist.filter((id) => stats.bySkin.has(id)).length;
    let paidOwned = 0;
    if (index && owned.ready) {
      for (const id of owned.ownedLevels) if (index.skinsByLevel[id]?.contentTierUuid) paidOwned++;
    }
    return [
      { id: 'first', icon: '👋', title: 'Ngày đầu tiên', have: streak.totalDays, need: 1 },
      { id: 'week', icon: '🔥', title: 'Một tuần chăm chỉ', have: streak.best, need: 7 },
      { id: 'month', icon: '💎', title: 'Fan cứng 30 ngày', have: streak.best, need: 30 },
      { id: 'hunter', icon: '🎯', title: 'Săn được skin yêu thích', have: wishSeen, need: 1 },
      { id: 'eye', icon: '👀', title: 'Đã thấy 100 skin', have: stats.bySkin.size, need: 100 },
      { id: 'collector', icon: '🏆', title: 'Sở hữu 25 skin', have: paidOwned, need: 25 },
    ];
  }, [streak, stats, wishlist, index, owned.ready, owned.ownedLevels]);

  const doneCount = achievements.filter((a) => a.have >= a.need).length;

  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.flame}>{streak.current > 0 ? '🔥' : '🌱'}</Text>
        <View style={styles.flex}>
          <Text style={styles.streak}>
            {t('{n} ngày liên tiếp', { n: streak.current })}
          </Text>
          <Text style={styles.caption}>
            {t('Kỷ lục {best} ngày · đã mở app {total} ngày', { best: streak.best, total: streak.totalDays })}
          </Text>
        </View>
        <Text style={styles.count}>
          {doneCount}/{achievements.length}
        </Text>
      </View>
      <View style={styles.grid}>
        {achievements.map((a) => (
          <AchievementChip key={a.id} a={a} />
        ))}
      </View>
    </View>
  );
}

export const StreakCard = memo(StreakCardBase);

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flame: { fontSize: 30 },
  flex: { flex: 1 },
  streak: { ...Type.subtitle, fontSize: 18 },
  caption: { ...Type.caption, fontSize: 12 },
  count: { ...Type.label },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    width: '31.5%',
    alignItems: 'center',
    gap: 2,
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm,
    paddingHorizontal: 4,
  },
  chipDone: { borderColor: Colors.win + '88' },
  chipIcon: { fontSize: 22 },
  locked: { opacity: 0.35 },
  chipTitle: { color: Colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  lockedText: { color: Colors.textMuted },
  chipProgress: { color: Colors.textMuted, fontSize: 11, fontWeight: '800' },
});
