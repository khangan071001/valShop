import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';

import { describeRiotError } from '@/api/riotClient';
import { riotQueryKeys } from '@/api/riotEndpoints';
import { CountdownTimer } from '@/components/CountdownTimer';
import { CurrencyAmount } from '@/components/CurrencyAmount';
import { LoginGate } from '@/components/LoginGate';
import { ProUpsell } from '@/components/ProUpsell';
import { Skeleton } from '@/components/ui/Skeleton';
import { CURRENCY, getTierMeta } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { formatNumber, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { persistedInitial, writeQueryCache } from '@/services/queryCache';
import { fetchAndRecordStorefront } from '@/services/shopHistory';
import { formatRiotId, useAuthStore, type RiotAccount } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';
import type { StorefrontResponse } from '@/types/riot';

/** Saved shop that is still valid (shop reset time not reached yet). */
function stillValid(entry: { t: number; data: StorefrontResponse }): boolean {
  return entry.t + entry.data.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000 > Date.now();
}

/** Shop for any account — shares the cache with the Store tab (same query key). */
function useAccountStorefront(account: RiotAccount) {
  return useQuery({
    queryKey: riotQueryKeys.storefront(account.puuid, account.shard),
    queryFn: async () => {
      const data = await fetchAndRecordStorefront(account.puuid);
      writeQueryCache('storefront', account.puuid, account.shard, data);
      return data;
    },
    ...persistedInitial<StorefrontResponse>('storefront', account.puuid, account.shard, stillValid),
    staleTime: 5 * 60 * 1000,
  });
}

function AccountShop({ account, active }: { account: RiotAccount; active: boolean }) {
  const t = useT();
  const { data: index } = useAssetIndex();
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const query = useAccountStorefront(account);
  const data = query.data;

  const offers = useMemo(() => {
    if (!data) return [];
    const prices = new Map(data.SkinsPanelLayout.SingleItemStoreOffers.map((o) => [o.OfferID, o.Cost[CURRENCY.VP]]));
    return data.SkinsPanelLayout.SingleItemOffers.map((levelUuid) => ({
      levelUuid,
      skin: index?.skinsByLevel[levelUuid],
      price: prices.get(levelUuid) ?? 0,
      wished: wishlist.includes(levelUuid),
    }));
  }, [data, index, wishlist]);

  const nightCount = data?.BonusStore?.BonusStoreOffers.length ?? 0;
  const total = offers.reduce((s, o) => s + o.price, 0);

  const openShop = () => {
    switchAccount(account.puuid);
    router.navigate('/');
  };

  return (
    <View style={[styles.card, active && styles.cardActive]}>
      <View style={styles.cardHead}>
        <View style={styles.flex}>
          <Text style={styles.riotId} numberOfLines={1}>
            {formatRiotId(account)}
          </Text>
          <Text style={styles.caption}>
            {account.shard.toUpperCase()}
            {active ? t(' · đang dùng') : ''}
          </Text>
        </View>
        {data ? (
          <CountdownTimer
            endAt={query.dataUpdatedAt + data.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000}
            style={styles.timer}
          />
        ) : null}
      </View>

      {query.isPending ? (
        <Skeleton height={150} />
      ) : !data ? (
        <Text style={styles.error}>{describeRiotError(query.error)}</Text>
      ) : (
        <>
          <View style={styles.grid}>
            {offers.map((o) => {
              const tier = getTierMeta(o.skin?.contentTierUuid);
              return (
                <Pressable
                  key={o.levelUuid}
                  onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: o.levelUuid } })}
                  style={({ pressed }) => [
                    styles.tile,
                    { borderColor: o.wished ? Colors.accent : (tier?.color ?? Colors.border) + '88' },
                    pressed && styles.pressed,
                  ]}>
                  {o.skin?.levels[0]?.displayIcon ?? o.skin?.displayIcon ? (
                    <Image
                      source={o.skin?.levels[0]?.displayIcon ?? o.skin?.displayIcon ?? undefined}
                      style={styles.tileImage}
                      contentFit="contain"
                      cachePolicy="memory-disk"
                    />
                  ) : (
                    <View style={styles.tileImage} />
                  )}
                  <Text style={styles.tileName} numberOfLines={1}>
                    {o.wished ? '❤ ' : ''}
                    {o.skin?.displayName ?? t('Skin súng mới')}
                  </Text>
                  <CurrencyAmount currency="VP" amount={o.price} size={12} />
                </Pressable>
              );
            })}
          </View>
          <View style={styles.footer}>
            <Text style={styles.caption}>
              {t('Cả 4 skin: {vp} VP', { vp: formatNumber(total) })}
              {nightCount > 0 ? t(' · 🌙 Chợ Đêm đang mở') : ''}
            </Text>
            {!active && (
              <Pressable onPress={openShop} hitSlop={8}>
                <Text style={styles.link}>{t('Mở shop ›')}</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
    </View>
  );
}

function AllShopsContent() {
  const t = useT();
  const accounts = useAuthStore((s) => s.accounts);
  const activePuuid = useAuthStore((s) => s.activePuuid);
  const list = useMemo(() => Object.values(accounts).sort((a, b) => a.addedAt - b.addedAt), [accounts]);
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const refresh = async () => {
    setRefreshing(true);
    await queryClient.invalidateQueries({ queryKey: ['riot', 'storefront'] }).catch(() => {});
    setRefreshing(false);
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.accent} />}>
      <Text style={styles.caption}>
        {t('Shop hôm nay của {n} tài khoản. ❤ = skin trong Yêu thích.', { n: list.length })}
      </Text>
      {list.map((a) => (
        <AccountShop key={a.puuid} account={a} active={a.puuid === activePuuid} />
      ))}
    </ScrollView>
  );
}

export default function AllShopsScreen() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  return (
    <LoginGate title={t('Shop mọi tài khoản')}>
      {isPro ? (
        <AllShopsContent />
      ) : (
        <View style={styles.center}>
          <ProUpsell
            title={t('Shop mọi tài khoản')}
            body={t('Xem shop hôm nay của tất cả tài khoản trên một màn hình, không cần chuyển qua lại — có trong gói Pro.')}
          />
        </View>
      )}
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  flex: { flex: 1 },
  caption: { ...Type.caption, fontSize: 12 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.md,
  },
  cardActive: { borderColor: Colors.accent + '88' },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  riotId: { ...Type.subtitle },
  timer: { fontSize: 14, color: Colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  tile: {
    width: '48.5%',
    backgroundColor: Colors.surfaceAlt,
    borderWidth: 1,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    gap: 4,
  },
  tileImage: { width: '100%', height: 48 },
  tileName: { color: Colors.text, fontSize: 12, fontWeight: '700' },
  footer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { color: Colors.accent, fontWeight: '800', fontSize: 13 },
  error: { ...Type.caption, color: Colors.loss },
  pressed: { opacity: 0.8 },
});
