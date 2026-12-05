import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { describeRiotError } from '@/api/riotClient';
import { AccountSwitcher } from '@/components/AccountSwitcher';
import { BundleBanner } from '@/components/BundleBanner';
import { CountdownPill } from '@/components/CountdownPill';
import { CurrencyAmount } from '@/components/CurrencyAmount';
import { LoginGate } from '@/components/LoginGate';
import { ProBadge } from '@/components/ProUpsell';
import { ShopScoreCard } from '@/components/ShopScoreCard';
import { ShopSkinCard } from '@/components/ShopSkinCard';
import { TodayVerdict, VpSummary } from '@/components/VpCalc';
import { Skeleton } from '@/components/ui/Skeleton';
import { ErrorState, StaleBanner } from '@/components/ui/StateView';
import { CURRENCY, getTierMeta } from '@/constants/currencies';
import { tipOfTheDay } from '@/constants/tips';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { WalletHeader } from '@/components/WalletHeader';
import { appearanceBadge, useAppearanceStats } from '@/services/appearanceStats';
import { ASSET_QUERY_KEY, syncAssets, useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { useShopResetHandler, useStorefront, useWallet } from '@/services/riotQueries';
import { shopDateKey, useShopHistory } from '@/services/shopHistory';
import { computeShopScore } from '@/services/shopScore';
import { useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';

/** Unknown skins already retried for data reload in this session (avoids reloading repeatedly). */
const resyncedUnknown = new Set<string>();

function ShopContent() {
  const t = useT();
  const assets = useAssetIndex();
  const index = assets.data;
  const queryClient = useQueryClient();
  const storefront = useStorefront();
  const wallet = useWallet();
  const onReset = useShopResetHandler();
  const accountCount = useAuthStore((s) => Object.keys(s.accounts).length);
  const isPro = useProStore((s) => s.isPro);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [sharing, setSharing] = useState(false);
  // Capturing a share image: hide wallet balance, account name and buttons so the image doesn't leak personal info.
  const [capturing, setCapturing] = useState(false);

  /** Capture the whole Shop content as a PNG then open the iOS share sheet. */
  const shareShop = async () => {
    if (!scrollRef.current || sharing) return;
    setSharing(true);
    setCapturing(true);
    try {
      // Wait 2 frames so the UI has hidden the private parts before capturing.
      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      // RN 0.88's ScrollView is a function component — cast for view-shot's legacy API.
      const uri = await captureRef(scrollRef as unknown as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 0.95,
        result: 'tmpfile',
        snapshotContentContainer: true,
      });
      setCapturing(false);
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('Shop VALORANT hôm nay'), UTI: 'public.png' });
    } catch {
      Alert.alert(t('Không chia sẻ được'), t('Vui lòng thử lại sau.'));
    } finally {
      setCapturing(false);
      setSharing(false);
    }
  };

  const fetchedAt = storefront.dataUpdatedAt;
  const data = storefront.data;

  const dailyOffers = useMemo(() => {
    if (!data || !index) return [];
    const prices = new Map(
      data.SkinsPanelLayout.SingleItemStoreOffers.map((o) => [o.OfferID, o.Cost[CURRENCY.VP]]),
    );
    return data.SkinsPanelLayout.SingleItemOffers.map((levelUuid) => ({
      levelUuid,
      skin: index.skinsByLevel[levelUuid],
      price: prices.get(levelUuid),
    }));
  }, [data, index]);

  // VP calculator: current balance against each skin and all 4 of today's skins. Hidden while capturing (would reveal the balance).
  const balance = capturing ? undefined : wallet.data?.VP;
  const totalDaily = dailyOffers.reduce((sum, o) => sum + (o.price ?? 0), 0);
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const wishedToday = useMemo(
    () => dailyOffers.filter((o) => o.skin && wishlist.includes(o.levelUuid)).map((o) => o.skin!.displayName),
    [dailyOffers, wishlist],
  );
  const dailyPrices = useMemo(() => dailyOffers.map((o) => o.price ?? 0), [dailyOffers]);
  // "First time seen" / "Back after a long time" badges from saved shop history (all accounts on the device).
  const appearance = useAppearanceStats();
  const badges = useMemo(() => {
    const today = shopDateKey();
    const map = new Map<string, string>();
    for (const o of dailyOffers) {
      const b = appearanceBadge(appearance, o.levelUuid, today);
      if (b?.kind === 'new') map.set(o.levelUuid, t('🆕 Lần đầu thấy'));
      else if (b?.kind === 'return') map.set(o.levelUuid, t('⏳ {n} ngày mới ra lại', { n: b.days }));
    }
    return map;
  }, [appearance, dailyOffers, t]);

  // Today's shop score: compare the total price with this account's own previous days.
  const activePuuid = useAuthStore((s) => s.puuid);
  const history = useShopHistory(activePuuid);
  const shopScore = useMemo(() => {
    if (dailyOffers.length === 0) return null;
    const today = shopDateKey();
    return computeShopScore({
      prices: dailyOffers.map((o) => o.price ?? 0),
      tierRanks: dailyOffers.map((o) => getTierMeta(o.skin?.contentTierUuid)?.rank ?? 0),
      wished: wishedToday.length,
      rare: badges.size,
      pastTotals: history.filter((h) => h.date !== today).map((h) => h.offers.reduce((s, o) => s + o.price, 0)),
    });
  }, [dailyOffers, wishedToday, badges, history]);

  const esportsCount = (data?.PluginStores ?? []).reduce((n, p) => n + (p.PluginOffers?.StoreOffers?.length ?? 0), 0);

  const bundles = data ? (data.FeaturedBundle.Bundles?.length ? data.FeaturedBundle.Bundles : [data.FeaturedBundle.Bundle]) : [];

  // Display only: highest discount in the Night Market.
  const maxDiscount = data?.BonusStore
    ? Math.max(0, ...data.BonusStore.BonusStoreOffers.map((o) => o.DiscountPercent))
    : 0;

  const refresh = () => {
    storefront.refetch();
    wallet.refetch();
    if (!index) assets.refetch();
  };

  // Skins released on patch day may not be on valorant-api when the app loaded data → reload skin data ONCE.
  const unknownIds = dailyOffers.filter((o) => !o.skin).map((o) => o.levelUuid).join(',');
  useEffect(() => {
    if (!unknownIds || resyncedUnknown.has(unknownIds)) return;
    resyncedUnknown.add(unknownIds);
    syncAssets(true)
      .then((fresh) => queryClient.setQueryData(ASSET_QUERY_KEY, fresh))
      .catch(() => undefined);
  }, [unknownIds, queryClient]);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={storefront.isRefetching} onRefresh={refresh} tintColor={Colors.accent} />
        }>
        <View style={styles.titleRow}>
          <Text style={styles.title} numberOfLines={2}>
            {t('CỬA HÀNG HẰNG NGÀY')}
          </Text>
          {data && !capturing && (
            <Pressable onPress={shareShop} hitSlop={10} style={styles.shareButton} disabled={sharing}>
              {sharing ? (
                <ActivityIndicator color={Colors.accent} size="small" />
              ) : (
                <Text style={styles.shareText}>{t('📷 Chụp shop')}</Text>
              )}
            </Pressable>
          )}
        </View>
        {!capturing && accountCount > 1 && <AccountSwitcher />}
        {!capturing && accountCount > 1 && (
          <Pressable
            style={({ pressed }) => [styles.allShops, pressed && styles.pressed]}
            onPress={() => router.push('/all-shops')}>
            <Text style={styles.allShopsText}>{t('👥 Xem shop của cả {n} tài khoản ›', { n: accountCount })}</Text>
            {!isPro && <ProBadge />}
          </Pressable>
        )}
        {!capturing && <WalletHeader />}
        {/* Shortcuts: Shop history (merged into the Store tab) and Accessories. */}
        {!capturing && (
          <View style={styles.quickRow}>
            <Pressable style={({ pressed }) => [styles.quickButton, pressed && styles.pressed]} onPress={() => router.push('/history')}>
              <Text style={styles.quickTitle}>{t('🕘 Lịch sử shop')}</Text>
              <Text style={styles.quickSub}>{t('Các ngày trước & thống kê')}</Text>
            </Pressable>
            <Pressable style={({ pressed }) => [styles.quickButton, pressed && styles.pressed]} onPress={() => router.push('/accessories')}>
              <Text style={styles.quickTitle}>{t('Phụ kiện')}</Text>
              <Text style={styles.quickSub}>{t('Mua bằng Kingdom Credits ›')}</Text>
            </Pressable>
          </View>
        )}

        {!index && assets.isError ? (
          <ErrorState message={t('Không tải được dữ liệu. Kiểm tra kết nối mạng.')} onRetry={() => assets.refetch()} />
        ) : storefront.isPending || !index ? (
          <ShopSkeleton />
        ) : storefront.isError && !data ? (
          <ErrorState message={describeRiotError(storefront.error)} onRetry={() => storefront.refetch()} />
        ) : (
          <>
            {storefront.isError && data ? <StaleBanner updatedAt={fetchedAt} onRetry={refresh} /> : null}
            {data && (
              <CountdownPill
                label={t('SKIN HẰNG NGÀY')}
                caption={t('Làm mới sau')}
                endAt={fetchedAt + data.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000}
                onExpire={onReset}
              />
            )}

            {balance !== undefined && (
              <TodayVerdict balance={balance} prices={dailyPrices} wished={wishedToday} />
            )}
            {shopScore && !capturing && <ShopScoreCard result={shopScore} />}

            <View style={styles.dailyList}>
              {dailyOffers.map(({ levelUuid, skin, price }) =>
                skin ? (
                  <ShopSkinCard
                    key={levelUuid}
                    skin={skin}
                    skinLevelUuid={levelUuid}
                    price={price}
                    balance={balance}
                    badge={capturing ? undefined : badges.get(levelUuid)}
                    onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })}
                  />
                ) : (
                  <View key={levelUuid} style={styles.unknown}>
                    <Text style={styles.muted}>{t('Skin mới — đang chờ cập nhật dữ liệu')}</Text>
                    {price ? <CurrencyAmount currency="VP" amount={price} size={18} /> : null}
                  </View>
                ),
              )}
            </View>

            {balance !== undefined && totalDaily > 0 && (
              <VpSummary balance={balance} total={totalDaily} count={dailyOffers.length} />
            )}

            {data?.BonusStore && (
              <Pressable
                style={({ pressed }) => [styles.nightBanner, pressed && styles.pressed]}
                onPress={() => router.push('/night-market')}>
                <View style={styles.nightText}>
                  <Text style={styles.nightTitle}>{t('CHỢ ĐÊM ĐANG MỞ')}</Text>
                  <Text style={styles.quickSub}>{t('Lật 6 thẻ giảm giá ›')}</Text>
                </View>
                {maxDiscount > 0 && (
                  <View style={styles.discountBadge}>
                    <Text style={styles.discountUpTo}>{t('đến')}</Text>
                    <Text style={styles.discountText}>-{maxDiscount}%</Text>
                  </View>
                )}
              </Pressable>
            )}

            {bundles.map((b) => (
              <BundleBanner key={b.ID} bundle={b} fetchedAt={fetchedAt} onExpire={onReset} />
            ))}

            {esportsCount > 0 && (
              <Pressable
                style={({ pressed }) => [styles.nightBanner, pressed && styles.pressed]}
                onPress={() => router.push('/esports')}>
                <View style={styles.nightText}>
                  <Text style={styles.nightTitle}>{t('CỬA HÀNG E-SPORTS')}</Text>
                  <Text style={styles.quickSub}>{t('{n} gói đội tuyển VCT ›', { n: esportsCount })}</Text>
                </View>
                <Text style={styles.esportsIcon}>🏆</Text>
              </Pressable>
            )}

            {!capturing && <Text style={styles.tip}>{t('💡 Mẹo: {tip}', { tip: t(tipOfTheDay()) })}</Text>}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Placeholder matching the Shop layout while loading (instead of a spinner). */
function ShopSkeleton() {
  return (
    <View style={styles.dailyList}>
      <Skeleton height={56} />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} height={168} radius={0} />
      ))}
      <Skeleton height={170} />
    </View>
  );
}

export default function ShopScreen() {
  const t = useT();
  return (
    <LoginGate title={t('Cửa hàng')}>
      <ShopContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  // Background set on the content so the "Capture shop" image has the app background instead of black.
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3, backgroundColor: Colors.background },
  quickRow: { flexDirection: 'row', gap: Spacing.md },
  tip: { ...Type.caption, fontSize: 12, lineHeight: 18, textAlign: 'center', paddingHorizontal: Spacing.md },
  allShops: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, alignSelf: 'flex-start' },
  allShopsText: { color: Colors.accent, fontWeight: '800', fontSize: 13 },
  quickButton: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 2,
  },
  quickSub: { ...Type.caption, fontSize: 12 },
  quickTitle: { ...Type.body, fontWeight: '800', fontSize: 14 },
  pressed: { opacity: 0.8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md },
  shareButton: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
    minWidth: 90,
    alignItems: 'center',
  },
  shareText: { color: Colors.text, fontWeight: '700' },
  // Long names wrap to 2 lines on narrow devices: slightly smaller text than the other tabs' titles.
  title: { ...Type.display, fontSize: 26, lineHeight: 30, flexShrink: 1 },
  dailyList: { gap: Spacing.md },
  unknown: {
    minHeight: 150,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  muted: { ...Type.caption, textAlign: 'center' },
  nightBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.md,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.md,
    padding: Spacing.lg,
  },
  nightText: { flexShrink: 1, gap: 4 },
  esportsIcon: { fontSize: 30 },
  nightTitle: { ...Type.subtitle, color: Colors.accent, letterSpacing: 1.5 },
  discountBadge: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    alignItems: 'center',
  },
  discountUpTo: { color: Colors.white, fontSize: 10, fontWeight: '800', textTransform: 'uppercase' },
  discountText: { ...Type.number, color: Colors.white, fontSize: 22 },
});
