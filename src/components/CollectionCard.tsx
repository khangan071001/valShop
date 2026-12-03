import { router } from 'expo-router';
import { useMemo } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { CONTENT_TIER } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { ProBadge } from '@/components/ProUpsell';

const TIERS = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);

/** Thống kê bộ sưu tập skin: tổng số đã có và theo từng bậc hiếm. */
export function CollectionCard() {
  const t = useT();
  const locale = useLocale();
  const { data: index } = useAssetIndex();
  const owned = useOwnedItems();
  const isPro = useProStore((st) => st.isPro);

  const stats = useMemo(() => {
    if (!index || !owned.ready) return null;
    const byTier = new Map<string, { total: number; owned: number }>(TIERS.map((t) => [t.uuid, { total: 0, owned: 0 }]));
    let total = 0;
    let ownedCount = 0;
    let fullyUpgraded = 0;
    for (const [levelUuid, skin] of Object.entries(index.skinsByLevel)) {
      if (!skin.contentTierUuid) continue;
      total++;
      const tier = byTier.get(skin.contentTierUuid);
      if (tier) tier.total++;
      if (owned.ownedLevels.has(levelUuid)) {
        ownedCount++;
        if (tier) tier.owned++;
        if (skin.levels.length > 1 && skin.levels.every((l) => owned.ownedLevels.has(l.uuid))) fullyUpgraded++;
      }
    }
    return { total, ownedCount, fullyUpgraded, byTier };
  }, [index, owned.ready, owned.ownedLevels]);

  if (!stats) {
    if (owned.isError) return <Text style={styles.error}>{describeRiotError(owned.error)}</Text>;
    return <ActivityIndicator color={Colors.accent} />;
  }

  const percent = stats.total ? Math.round((stats.ownedCount / stats.total) * 100) : 0;

  return (
    <View style={styles.container}>
      <View style={styles.summary}>
        <Text style={styles.big}>{stats.ownedCount.toLocaleString(locale)}</Text>
        <Text style={styles.muted}>
          {t('/ {total} skin ({percent}%)', { total: stats.total.toLocaleString(locale), percent })}
          {stats.fullyUpgraded > 0 ? t(' · {n} skin nâng cấp tối đa', { n: stats.fullyUpgraded }) : ''}
        </Text>
      </View>

      {TIERS.map((tier) => {
        const s = stats.byTier.get(tier.uuid);
        if (!s || s.total === 0) return null;
        return (
          <View key={tier.uuid} style={styles.tierRow}>
            <Text style={[styles.tierName, { color: tier.color }]}>{tier.name}</Text>
            <View style={styles.bar}>
              <View style={[styles.fill, { width: `${(s.owned / s.total) * 100}%`, backgroundColor: tier.color }]} />
            </View>
            <Text style={styles.tierCount}>
              {s.owned}/{s.total}
            </Text>
          </View>
        );
      })}

      <Pressable
        onPress={() => router.navigate({ pathname: '/arsenal', params: { owned: '1', ts: String(Date.now()) } })}
        style={({ pressed }) => [styles.button, pressed && { opacity: 0.7 }]}>
        <Text style={styles.buttonText}>{t('Xem bộ sưu tập trong Arsenal ›')}</Text>
      </Pressable>
      <Pressable
        onPress={() => router.push('/collections')}
        style={({ pressed }) => [styles.button, styles.themeButton, pressed && { opacity: 0.7 }]}>
        <Text style={styles.buttonText}>{t('Xem theo bộ (Prime, Reaver…) ›')}</Text>
        {!isPro && <ProBadge />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  themeButton: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  container: { gap: Spacing.sm },
  summary: { flexDirection: 'row', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' },
  big: { color: Colors.owned, fontSize: 28, fontWeight: '900' },
  muted: { color: Colors.textMuted, fontSize: 13, flexShrink: 1 },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  tierName: { width: 72, fontSize: 12, fontWeight: '800' },
  bar: { flex: 1, height: 6, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, overflow: 'hidden' },
  fill: { height: '100%' },
  tierCount: { width: 64, textAlign: 'right', color: Colors.textMuted, fontSize: 12, fontVariant: ['tabular-nums'] },
  button: { marginTop: Spacing.xs, paddingVertical: Spacing.xs },
  buttonText: { color: Colors.text, fontWeight: '700' },
  error: { color: Colors.accent },
});
