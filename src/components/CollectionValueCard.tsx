import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { ProUpsell } from '@/components/ProUpsell';
import { CONTENT_TIER, getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { cheapestTopUp } from '@/constants/vpPacks';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedItems } from '@/services/ownedItems';
import { useProStore } from '@/services/pro';
import { readHistory } from '@/services/shopHistory';
import { getAccounts } from '@/store/useAuthStore';

/**
 * Giá niêm yết phổ biến theo bậc (VP). Riot đã tắt API bảng giá nên đây là ước tính;
 * skin từng xuất hiện trong shop của bạn thì dùng đúng giá đã thấy.
 */
const GUN_PRICE: Record<string, number> = {
  [CONTENT_TIER.SELECT.uuid]: 875,
  [CONTENT_TIER.DELUXE.uuid]: 1275,
  [CONTENT_TIER.PREMIUM.uuid]: 1775,
  [CONTENT_TIER.EXCLUSIVE.uuid]: 2175,
  [CONTENT_TIER.ULTRA.uuid]: 2475,
};
const MELEE_PRICE: Record<string, number> = {
  [CONTENT_TIER.SELECT.uuid]: 1750,
  [CONTENT_TIER.DELUXE.uuid]: 2550,
  [CONTENT_TIER.PREMIUM.uuid]: 3550,
  [CONTENT_TIER.EXCLUSIVE.uuid]: 4350,
  [CONTENT_TIER.ULTRA.uuid]: 4950,
};

const TIERS = Object.values(CONTENT_TIER).sort((a, b) => b.rank - a.rank);
const vnd = (n: number) => `${n.toLocaleString('vi-VN')}đ`;

/** Giá thật đã thấy trong shop hằng ngày của mọi tài khoản trên máy (levelUuid → VP). */
function seenPrices(): Map<string, number> {
  const map = new Map<string, number>();
  for (const account of getAccounts()) {
    for (const snap of readHistory(account.puuid)) {
      for (const o of snap.offers) if (o.price > 0 && !map.has(o.levelUuid)) map.set(o.levelUuid, o.price);
    }
  }
  return map;
}

/** Thẻ "Định giá kho skin" (Pro): tổng VP ước tính, quy ra tiền nạp ZaloPay, theo bậc, top skin đắt nhất. */
export function CollectionValueCard() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const { data: index } = useAssetIndex();
  const owned = useOwnedItems();
  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [capturing, setCapturing] = useState(false);

  const value = useMemo(() => {
    if (!isPro || !index || !owned.ready) return null;
    const seen = seenPrices();
    const byTier = new Map<string, { count: number; vp: number }>();
    const items: { levelUuid: string; name: string; image: string | null; vp: number }[] = [];
    let total = 0;
    let exact = 0;
    for (const levelUuid of owned.ownedLevels) {
      const skin = index.skinsByLevel[levelUuid];
      // Skin mặc định / Battle Pass / hợp đồng đặc vụ không có bậc → không bán bằng VP, bỏ qua.
      if (!skin?.contentTierUuid) continue;
      const table = skin.weaponCategory === 'Melee' ? MELEE_PRICE : GUN_PRICE;
      const known = seen.get(levelUuid);
      const vp = known ?? table[skin.contentTierUuid];
      if (!vp) continue;
      if (known) exact++;
      total += vp;
      const tier = byTier.get(skin.contentTierUuid) ?? { count: 0, vp: 0 };
      tier.count++;
      tier.vp += vp;
      byTier.set(skin.contentTierUuid, tier);
      items.push({ levelUuid, name: skin.displayName, image: skin.levels[0]?.displayIcon ?? skin.displayIcon, vp });
    }
    items.sort((a, b) => b.vp - a.vp);
    return { total, count: items.length, exact, byTier, top: items.slice(0, 3), money: cheapestTopUp(total)?.vnd ?? 0 };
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
  if (!value) return <ActivityIndicator color={Colors.accent} />;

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
