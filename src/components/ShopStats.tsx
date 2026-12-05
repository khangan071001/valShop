import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { CONTENT_TIER } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { shopDateKey, type ShopSnapshot } from '@/services/shopHistory';
import { useWishlistStore } from '@/store/useWishlistStore';

const TIERS = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);
const DAY_MS = 86_400_000;

function daysBetween(fromDate: string, toDate: string) {
  return Math.round((Date.parse(toDate) - Date.parse(fromDate)) / DAY_MS);
}

/** Stats from the shop history saved on the device (only counts days the app recorded). */
export function ShopStats({ snapshots }: { snapshots: ShopSnapshot[] }) {
  const t = useT();
  const locale = useLocale();
  const { data: index } = useAssetIndex();
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);

  const stats = useMemo(() => {
    const appearances = new Map<string, { count: number; lastSeen: string; price: number }>();
    const tierCounts = new Map<string, number>();
    let totalVp = 0;
    let offers = 0;

    for (const snap of snapshots) {
      for (const o of snap.offers) {
        offers++;
        totalVp += o.price;
        const prev = appearances.get(o.levelUuid);
        appearances.set(o.levelUuid, {
          count: (prev?.count ?? 0) + 1,
          lastSeen: prev && prev.lastSeen > snap.date ? prev.lastSeen : snap.date,
          price: o.price,
        });
        const tier = index?.skinsByLevel[o.levelUuid]?.contentTierUuid;
        if (tier) tierCounts.set(tier, (tierCounts.get(tier) ?? 0) + 1);
      }
    }

    const top = [...appearances.entries()]
      .filter(([, v]) => v.count > 1)
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 5);

    return { appearances, tierCounts, totalVp, offers, top };
  }, [snapshots, index]);

  if (snapshots.length === 0) {
    return <Text style={styles.empty}>{t('Chưa có dữ liệu. Thống kê sẽ xuất hiện sau vài ngày app ghi lại shop.')}</Text>;
  }

  const first = snapshots[snapshots.length - 1]!.date;
  const latest = snapshots[0]!.date;
  const today = shopDateKey();
  const maxTier = Math.max(1, ...stats.tierCounts.values());

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.summaryRow}>
        <Stat label={t('Ngày đã ghi')} value={snapshots.length.toLocaleString(locale)} />
        <Stat label={t('Skin khác nhau')} value={stats.appearances.size.toLocaleString(locale)} />
        <Stat
          label={t('TB giá / ngày')}
          value={`${Math.round(stats.totalVp / snapshots.length).toLocaleString(locale)}`}
          suffix="VP"
        />
      </View>
      <Text style={styles.range}>
        {t('Từ {first} đến {latest} · {offers} lượt skin', { first, latest, offers: stats.offers })}
      </Text>

      <View style={styles.card}>
        <Text style={styles.section}>{t('WISHLIST — LẦN CUỐI XUẤT HIỆN')}</Text>
        {wishlist.length === 0 ? (
          <Text style={styles.muted}>{t('Wishlist trống.')}</Text>
        ) : (
          wishlist.map((id) => {
            const skin = index?.skinsByLevel[id];
            const seen = stats.appearances.get(id);
            return (
              <Pressable
                key={id}
                style={styles.wishRow}
                onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: id } })}>
                <Text style={styles.wishName} numberOfLines={1}>
                  {skin?.displayName ?? 'Skin'}
                </Text>
                <Text style={[styles.wishSeen, seen && { color: Colors.owned }]}>
                  {seen
                    ? t('{count} lần · {when}', {
                        count: seen.count,
                        when:
                          // Compared with TODAY (not the latest saved shop date — the app may not have been opened for days).
                          daysBetween(seen.lastSeen, today) === 0
                            ? t('hôm nay')
                            : t('{n} ngày trước', { n: daysBetween(seen.lastSeen, today) }),
                      })
                    : t('Chưa thấy ({n} ngày)', { n: snapshots.length })}
                </Text>
              </Pressable>
            );
          })
        )}
      </View>

      <View style={styles.card}>
        <Text style={styles.section}>{t('BẬC HIẾM TRONG SHOP')}</Text>
        {TIERS.map((tier) => {
          const count = stats.tierCounts.get(tier.uuid) ?? 0;
          return (
            <View key={tier.uuid} style={styles.tierRow}>
              <Text style={[styles.tierName, { color: tier.color }]}>{tier.name}</Text>
              <View style={styles.bar}>
                <View style={[styles.fill, { width: `${(count / maxTier) * 100}%`, backgroundColor: tier.color }]} />
              </View>
              <Text style={styles.tierCount}>
                {stats.offers ? Math.round((count / stats.offers) * 100) : 0}%
              </Text>
            </View>
          );
        })}
      </View>

      {stats.top.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.section}>{t('XUẤT HIỆN NHIỀU NHẤT')}</Text>
          {stats.top.map(([id, v]) => {
            const skin = index?.skinsByLevel[id];
            return (
              <Pressable
                key={id}
                style={styles.topRow}
                onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: id } })}>
                <Image
                  source={skin?.levels[0]?.displayIcon ?? skin?.displayIcon ?? undefined}
                  style={styles.topImage}
                  contentFit="contain"
                />
                <Text style={styles.wishName} numberOfLines={1}>
                  {skin?.displayName ?? 'Skin'}
                </Text>
                <Text style={styles.topCount}>{v.count}×</Text>
              </Pressable>
            );
          })}
        </View>
      )}
    </ScrollView>
  );
}

function Stat({ label, value, suffix }: { label: string; value: string; suffix?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>
        {value}
        {suffix ? <Text style={styles.statSuffix}> {suffix}</Text> : null}
      </Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  empty: { color: Colors.textMuted, textAlign: 'center', margin: Spacing.xxl, lineHeight: 22 },
  summaryRow: { flexDirection: 'row', gap: Spacing.sm },
  stat: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 2,
  },
  statValue: { color: Colors.text, fontSize: 20, fontWeight: '900' },
  statSuffix: { color: Colors.textMuted, fontSize: 12 },
  range: { color: Colors.textDim, fontSize: 12, textAlign: 'center' },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  section: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  muted: { color: Colors.textMuted, fontSize: 12 },
  wishRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, paddingVertical: 2 },
  wishName: { flex: 1, color: Colors.text, fontWeight: '700', fontSize: 13 },
  wishSeen: { color: Colors.textMuted, fontSize: 12 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  tierName: { width: 72, fontSize: 12, fontWeight: '800' },
  bar: { flex: 1, height: 6, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, overflow: 'hidden' },
  fill: { height: '100%' },
  tierCount: { width: 40, textAlign: 'right', color: Colors.textMuted, fontSize: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  topImage: { width: 56, height: 22 },
  topCount: { color: Colors.accent, fontWeight: '900' },
});
