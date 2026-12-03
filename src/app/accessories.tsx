import { router } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { CountdownTimer } from '@/components/CountdownTimer';
import { CurrencyAmount } from '@/components/CurrencyAmount';
import { ItemTile } from '@/components/ItemTile';
import { LoginGate } from '@/components/LoginGate';
import { ProBadge } from '@/components/ProUpsell';
import { CURRENCY } from '@/constants/currencies';
import { Colors, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { resolveItemDisplay, useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { useShopResetHandler, useStorefront, useWallet } from '@/services/riotQueries';
import { useAccessoryWishlistStore } from '@/store/useAccessoryWishlistStore';

function AccessoriesContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const storefront = useStorefront();
  const wallet = useWallet();
  const onReset = useShopResetHandler();
  const isPro = useProStore((s) => s.isPro);
  const favIds = useAccessoryWishlistStore((s) => s.itemIds);
  const toggleFav = useAccessoryWishlistStore((s) => s.toggle);

  if (storefront.isPending) return <ActivityIndicator color={Colors.accent} size="large" style={styles.loader} />;
  if (storefront.isError && !storefront.data) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{describeRiotError(storefront.error)}</Text>
        <Pressable onPress={() => storefront.refetch()}>
          <Text style={styles.link}>{t('Thử lại')}</Text>
        </Pressable>
      </View>
    );
  }

  const store = storefront.data.AccessoryStore;
  if (!store || store.AccessoryStoreOffers.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>{t('Hiện chưa có phụ kiện nào được bán.')}</Text>
      </View>
    );
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl
          refreshing={storefront.isRefetching}
          onRefresh={() => {
            storefront.refetch();
          }}
          tintColor={Colors.accent}
        />
      }>
      <View style={styles.headerRow}>
        <View style={styles.balance}>
          <Text style={styles.label}>{t('SỐ DƯ')}</Text>
          <CurrencyAmount currency="KC" amount={wallet.data?.KC} size={15} />
        </View>
        <View style={styles.balance}>
          <Text style={styles.label}>{t('LÀM MỚI SAU')}</Text>
          <CountdownTimer
            endAt={storefront.dataUpdatedAt + store.AccessoryStoreRemainingDurationInSeconds * 1000}
            onExpire={onReset}
            style={styles.timer}
          />
        </View>
      </View>

      <Pressable
        onPress={() => router.push('/accessory-wishlist')}
        style={({ pressed }) => [styles.favLink, pressed && { opacity: 0.7 }]}>
        <Text style={styles.favText}>{t('❤ Phụ kiện yêu thích · báo khi lên cửa hàng ({n}) ›', { n: favIds.length })}</Text>
        {!isPro && <ProBadge />}
      </Pressable>

      <View style={styles.grid}>
        {store.AccessoryStoreOffers.map((o) => {
          const reward = o.Offer.Rewards[0];
          if (!reward) return null;
          return (
            <View key={o.Offer.OfferID} style={styles.cell}>
              <ItemTile
                item={resolveItemDisplay(reward.ItemTypeID, reward.ItemID, index)}
                price={o.Offer.Cost[CURRENCY.KC]}
                currency="KC"
              />
              {isPro && (
                <Pressable onPress={() => toggleFav(reward.ItemID)} hitSlop={10} style={styles.heart}>
                  <Text style={[styles.heartText, favIds.includes(reward.ItemID) && styles.heartActive]}>
                    {favIds.includes(reward.ItemID) ? '♥' : '♡'}
                  </Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

export default function AccessoriesScreen() {
  const t = useT();
  return (
    <LoginGate title={t('Phụ kiện')}>
      <AccessoriesContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  loader: { marginTop: Spacing.xxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xxl, gap: Spacing.md },
  muted: { color: Colors.textMuted, fontSize: 14, textAlign: 'center' },
  error: { color: Colors.accent, textAlign: 'center' },
  link: { color: Colors.text, fontWeight: '700', textDecorationLine: 'underline' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between' },
  balance: { gap: 4 },
  label: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  timer: { fontSize: 15, color: Colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  cell: { width: '47.8%' },
  favLink: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  favText: { color: Colors.accent, fontWeight: '800', fontSize: 13, flexShrink: 1 },
  heart: { position: 'absolute', top: 6, right: 8 },
  heartText: { fontSize: 20, color: Colors.textMuted },
  heartActive: { color: Colors.accent },
});
