import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { ProUpsell } from '@/components/ProUpsell';
import { CONTENT_TIER, getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { computeCollectionValue } from '@/services/collectionValue';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { ErrorState } from '@/components/ui/StateView';
import { describeRiotError } from '@/api/riotClient';

const TIERS = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** "Collection value" card (Pro): estimated total VP, converted to ZaloPay top-up money, by tier, top most expensive skins. */
export function CollectionValueCard() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const { data: index } = useAssetIndex();
  const owned = useOwnedItems();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [capturing, setCapturing] = useState(false);

  const value = useMemo(() => {
    if (!isPro || !index || !owned.ready) return null;
    const v = computeCollectionValue(index, owned.ownedLevels);
    return { ...v, top: v.items.slice(0, 3) };
  }, [isPro, index, owned.ready, owned.ownedLevels]);

  if (!isPro) {
    return (
      <ProUpsell
        compact
        title={t('Định giá kho skin')}
        body={t('Kho skin của bạn đáng bao nhiêu VP và bao nhiêu tiền nạp? Xem chi tiết theo bậc và chia sẻ ảnh — có trong gói Pro.')}
      />
    );
  }
  if (!value) {
    if (owned.isError && !owned.data) return <ErrorState message={describeRiotError(owned.error)} onRetry={() => owned.refetch()} />;
    return <ActivityIndicator color={Colors.accent} />;
  }

  const share = async () => {
    if (!cardRef.current) return;
    setCapturing(true);
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const uri = await captureRef(cardRef as unknown as Parameters<typeof captureRef>[0], { format: 'png', quality: 0.95, result: 'tmpfile' });
      setCapturing(false);
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Kho skin VALORANT của tôi') });
    } catch {
      Alert.alert(t('Không chia sẻ được'), t('Vui lòng thử lại sau.'));
    } finally {
      setCapturing(false);
    }
  };

  return (
    <View ref={cardRef} collapsable={false} style={styles.card}>
      <View style={styles.head}>
        <Text style={styles.label}>{t('💎 GIÁ TRỊ KHO SKIN')}</Text>
        {!capturing && (
          <Pressable onPress={share} hitSlop={10}>
            <Text style={styles.share}>{t('📷 Chia sẻ')}</Text>
          </Pressable>
        )}
      </View>

      <Text style={styles.total}>
        {value.total.toLocaleString('vi-VN')} <Text style={styles.unit}>VP</Text>
      </Text>
      <Text style={styles.money}>{t('≈ {money} nạp qua ZaloPay', { money: vnd(value.money) })}</Text>
      <Text style={styles.caption}>{t('{n} skin trả phí', { n: value.count })}</Text>

      <View style={styles.tiers}>
        {TIERS.map((tier) => {
          const s = value.byTier.get(tier.uuid);
          if (!s) return null;
          return (
            <View key={tier.uuid} style={styles.tierRow}>
              <View style={[styles.dot, { backgroundColor: tier.color }]} />
              <Text style={[styles.tierName, { color: tier.color }]}>{tier.name}</Text>
              <Text style={styles.tierCount}>× {s.count}</Text>
              <Text style={styles.tierVp}>{s.vp.toLocaleString('vi-VN')} VP</Text>
            </View>
          );
        })}
      </View>

      {value.top.length > 0 && (
        <View style={styles.topRow}>
          {value.top.map((s) => (
            <View
              key={s.levelUuid}
              style={[
                styles.topItem,
                { borderColor: (getTierMeta(index?.skinsByLevel[s.levelUuid]?.contentTierUuid)?.color ?? Colors.border) + '88' },
              ]}>
              {s.image ? <Image source={s.image} style={styles.topImage} contentFit="contain" cachePolicy="memory-disk" /> : null}
              <Text style={styles.topName} numberOfLines={1}>
                {s.name}
              </Text>
            </View>
          ))}
        </View>
      )}

      <Text style={styles.note}>
        {capturing
          ? 'Valo Shop Tracker'
          : t('Ước tính theo giá niêm yết từng bậc ({exact} skin dùng giá thật từ lịch sử shop). Không gồm skin Battle Pass / mặc định.', {
              exact: value.exact,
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
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...Type.label },
  share: { color: Colors.accent, fontWeight: '800', fontSize: 13 },
  total: { ...Type.number, fontSize: 34 },
  unit: { fontSize: 18, color: Colors.textMuted },
  money: { color: Colors.win, fontWeight: '800', fontSize: 15 },
  caption: { ...Type.caption, fontSize: 12 },
  tiers: { gap: 6, marginTop: Spacing.xs },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  dot: { width: 8, height: 8, borderRadius: 4 },
  tierName: { fontWeight: '800', fontSize: 13, width: 80 },
  tierCount: { ...Type.caption, flex: 1 },
  tierVp: { ...Type.number, fontSize: 13 },
  topRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.xs },
  topItem: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderRadius: Radius.sm,
    padding: Spacing.xs,
    gap: 2,
  },
  topImage: { width: '100%', height: 36 },
  topName: { color: Colors.text, fontSize: 10, fontWeight: '700' },
  note: { ...Type.caption, fontSize: 11, lineHeight: 15 },
});
