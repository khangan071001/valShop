import { Image } from 'expo-image';
import { router } from 'expo-router';
import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { CurrencyAmount } from '@/components/CurrencyAmount';
import { LoginGate } from '@/components/LoginGate';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/StateView';
import { VpNeedLine } from '@/components/VpCalc';
import { CURRENCY, ITEM_TYPE } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { getBundle, resolveItemDisplay, useAssetIndex, type AssetIndex } from '@/services/assetMapper';
import { useStorefront, useWallet } from '@/services/riotQueries';
import type { EsportsOffer } from '@/types/riot';
import type { ItemDisplay } from '@/types/valorant';

interface TeamPack {
  id: string;
  name: string;
  image: string | null;
  price: number;
  basePrice: number;
  discount: number;
  items: (ItemDisplay & { key: string })[];
}

function toPack(offer: EsportsOffer, index: AssetIndex | undefined): TeamPack {
  const info = offer.PurchaseInformation;
  const bundle = getBundle(info.DataAssetID, index);
  const items = (offer.SubOffers ?? []).flatMap((sub) =>
    (sub.PurchaseInformation.Rewards ?? [])
      .filter((r) => r.ItemTypeID !== ITEM_TYPE.CURRENCY)
      .map((r) => ({ key: r.ItemID, ...resolveItemDisplay(r.ItemTypeID, r.ItemID, index) })),
  );
  return {
    id: info.OfferID,
    name: bundle?.displayName ?? 'E-sports',
    image: bundle?.displayIcon ?? null,
    price: info.DiscountedCost?.[CURRENCY.VP] ?? info.Cost[CURRENCY.VP] ?? 0,
    basePrice: info.Cost[CURRENCY.VP] ?? 0,
    discount: info.DiscountedPercentage ?? 0,
    items,
  };
}

const PackCard = memo(function PackCard({ pack, balance }: { pack: TeamPack; balance: number | undefined }) {
  return (
    <View style={styles.card}>
      <View style={styles.hero}>
        {pack.image ? (
          <Image source={pack.image} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" transition={0} />
        ) : null}
        <View style={styles.shade} />
        <View style={styles.heroContent}>
          <Text style={styles.name} numberOfLines={1}>
            {pack.name}
          </Text>
          {pack.discount > 0 && (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>-{pack.discount}%</Text>
            </View>
          )}
        </View>
      </View>
      <View style={styles.items}>
        {pack.items.map((item) => (
          <Pressable
            key={item.key}
            disabled={!item.skinLevelUuid}
            onPress={() =>
              item.skinLevelUuid && router.push({ pathname: '/skin/[uuid]', params: { uuid: item.skinLevelUuid } })
            }
            style={({ pressed }) => [styles.item, pressed && styles.pressed]}>
            {item.image ? (
              <Image source={item.image} style={styles.itemImage} contentFit="contain" cachePolicy="memory-disk" transition={0} />
            ) : (
              <View style={styles.itemImage} />
            )}
            <Text style={styles.itemName} numberOfLines={2}>
              {item.name}
            </Text>
          </Pressable>
        ))}
      </View>
      <View style={styles.footer}>
        <CurrencyAmount
          currency="VP"
          amount={pack.price}
          strikeAmount={pack.basePrice > pack.price ? pack.basePrice : undefined}
          size={18}
        />
        {balance !== undefined ? <VpNeedLine price={pack.price} balance={balance} /> : null}
      </View>
    </View>
  );
});

function EsportsContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const storefront = useStorefront();
  const wallet = useWallet();
  const [query, setQuery] = useState('');

  const packs = useMemo(() => {
    const offers = (storefront.data?.PluginStores ?? []).flatMap((p) => p.PluginOffers?.StoreOffers ?? []);
    return offers.map((o) => toPack(o, index)).sort((a, b) => a.name.localeCompare(b.name));
  }, [storefront.data, index]);

  const q = query.trim().toLowerCase();
  const visible = useMemo(() => (q ? packs.filter((p) => p.name.toLowerCase().includes(q)) : packs), [packs, q]);
  const balance = wallet.data?.VP;

  const renderItem = useCallback(
    ({ item }: { item: TeamPack }) => <PackCard pack={item} balance={balance} />,
    [balance],
  );

  if (storefront.isPending) {
    return (
      <View style={styles.list}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} height={240} />
        ))}
      </View>
    );
  }
  if (storefront.isError && !storefront.data) {
    return (
      <View style={styles.center}>
        <ErrorState message={describeRiotError(storefront.error)} onRetry={() => storefront.refetch()} />
      </View>
    );
  }
  if (packs.length === 0) {
    return (
      <View style={styles.center}>
        <EmptyState icon="🏆" title={t('CHƯA CÓ GÓI E-SPORTS')} body={t('Riot hiện không bán gói đội tuyển nào cho tài khoản này.')} />
      </View>
    );
  }

  return (
    <FlatList
      data={visible}
      keyExtractor={(p) => p.id}
      renderItem={renderItem}
      contentContainerStyle={styles.list}
      keyboardDismissMode="on-drag"
      initialNumToRender={4}
      windowSize={5}
      ListHeaderComponent={
        <View style={styles.header}>
          <Text style={styles.subtitle}>
            {t('{n} gói đội tuyển VCT. Mua gói là ủng hộ đội bạn thích.', { n: packs.length })}
          </Text>
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('Tìm đội (vd. PRX, T1, FNC)…')}
            placeholderTextColor={Colors.textDim}
            style={styles.search}
            autoCorrect={false}
            autoCapitalize="none"
          />
        </View>
      }
      ListEmptyComponent={<Text style={styles.empty}>{t('Không tìm thấy đội phù hợp.')}</Text>}
    />
  );
}

export default function EsportsScreen() {
  const t = useT();
  return (
    <LoginGate title={t('E-sports')}>
      <EsportsContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  list: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  header: { gap: Spacing.sm },
  subtitle: { ...Type.caption },
  search: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.text,
    fontSize: 15,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  empty: { ...Type.caption, textAlign: 'center', marginTop: Spacing.xl },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  hero: { height: 110, justifyContent: 'flex-end' },
  shade: { ...StyleSheet.absoluteFill, backgroundColor: Colors.background + '88' },
  heroContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: Spacing.md, gap: Spacing.sm },
  name: { ...Type.title, flexShrink: 1, textTransform: 'uppercase' },
  badge: { backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingHorizontal: 8, paddingVertical: 3 },
  badgeText: { color: Colors.white, fontWeight: '900' },
  items: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, padding: Spacing.md },
  item: {
    width: '31%',
    backgroundColor: Colors.surfaceAlt,
    borderRadius: Radius.sm,
    padding: 6,
    gap: 4,
    alignItems: 'center',
  },
  itemImage: { width: '100%', height: 40 },
  itemName: { color: Colors.text, fontSize: 11, fontWeight: '700', textAlign: 'center' },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingBottom: Spacing.md,
    gap: Spacing.md,
  },
  pressed: { opacity: 0.8 },
});
