import { router } from 'expo-router';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { captureRef } from 'react-native-view-shot';

import { describeRiotError } from '@/api/riotClient';
import { AccountSwitcher } from '@/components/AccountSwitcher';
import { BundleBanner } from '@/components/BundleBanner';
import { CountdownTimer } from '@/components/CountdownTimer';
import { LoginGate } from '@/components/LoginGate';
import { SkinCard } from '@/components/SkinCard';
import { CURRENCY } from '@/constants/currencies';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { WalletHeader } from '@/components/WalletHeader';
import { useAssetIndex } from '@/services/assetMapper';
import { useShopResetHandler, useStorefront, useWallet } from '@/services/riotQueries';
import { useAuthStore } from '@/store/useAuthStore';

function ShopContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const storefront = useStorefront();
  const wallet = useWallet();
  const onReset = useShopResetHandler();
  const accountCount = useAuthStore((s) => Object.keys(s.accounts).length);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const [sharing, setSharing] = useState(false);

  /** Chụp toàn bộ nội dung Shop thành ảnh PNG rồi mở bảng chia sẻ của iOS. */
  const shareShop = async () => {
    if (!scrollRef.current || sharing) return;
    setSharing(true);
    try {
      // ScrollView của RN 0.88 là function component — ép kiểu cho API kiểu cũ của view-shot.
      const uri = await captureRef(scrollRef as unknown as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 0.95,
        result: 'tmpfile',
        snapshotContentContainer: true,
      });
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: t('Shop VALORANT hôm nay'), UTI: 'public.png' });
    } catch {
      Alert.alert(t('Không chia sẻ được'), t('Vui lòng thử lại sau.'));
    } finally {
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

  const bundles = data ? (data.FeaturedBundle.Bundles?.length ? data.FeaturedBundle.Bundles : [data.FeaturedBundle.Bundle]) : [];

  const refresh = () => {
    storefront.refetch();
    wallet.refetch();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl refreshing={storefront.isRefetching} onRefresh={refresh} tintColor={Colors.accent} />
        }>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t('CỬA HÀNG')}</Text>
          {data && (
            <Pressable onPress={shareShop} hitSlop={10} style={styles.shareButton} disabled={sharing}>
              {sharing ? (
                <ActivityIndicator color={Colors.accent} size="small" />
              ) : (
                <Text style={styles.shareText}>{t('⇪ Chia sẻ')}</Text>
              )}
            </Pressable>
          )}
        </View>
        {accountCount > 1 && <AccountSwitcher />}
        <WalletHeader />
        {/* Lối tắt: Lịch sử shop (đã gộp vào tab Cửa hàng) và Phụ kiện. */}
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

        {storefront.isPending || !index ? (
          <ActivityIndicator color={Colors.accent} size="large" style={styles.loader} />
        ) : storefront.isError ? (
          <View style={styles.errorBox}>
            <Text style={styles.error}>{describeRiotError(storefront.error)}</Text>
            <Pressable onPress={() => storefront.refetch()}>
              <Text style={styles.link}>{t('Thử lại')}</Text>
            </Pressable>
          </View>
        ) : (
          <>
            {bundles.map((b) => (
              <BundleBanner key={b.ID} bundle={b} fetchedAt={fetchedAt} onExpire={onReset} />
            ))}

            <View style={styles.sectionHeader}>
              <Text style={styles.section}>{t('SKIN HẰNG NGÀY')}</Text>
              {data && (
                <View style={styles.timer}>
                  <Text style={styles.timerLabel}>{t('LÀM MỚI SAU')}</Text>
                  <CountdownTimer
                    endAt={fetchedAt + data.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000}
                    onExpire={onReset}
                    style={styles.timerText}
                  />
                </View>
              )}
            </View>

            <View style={styles.grid}>
              {dailyOffers.map(({ levelUuid, skin, price }) => (
                <View key={levelUuid} style={styles.cell}>
                  {skin ? (
                    <SkinCard
                      skin={skin}
                      skinLevelUuid={levelUuid}
                      price={price}
                      onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })}
                    />
                  ) : (
                    <View style={styles.unknown}>
                      <Text style={styles.muted}>{t('Skin mới — đang chờ cập nhật dữ liệu')}</Text>
                    </View>
                  )}
                </View>
              ))}
            </View>

            <View style={styles.links}>
              {data?.BonusStore && (
                <Pressable style={[styles.linkCard, styles.nightLink]} onPress={() => router.push('/night-market')}>
                  <Text style={[styles.linkTitle, { color: Colors.accent }]}>{t('CHỢ ĐÊM ĐANG MỞ')}</Text>
                  <Text style={styles.muted}>{t('Lật 6 thẻ giảm giá ›')}</Text>
                </Pressable>
              )}
            </View>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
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
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  quickRow: { flexDirection: 'row', gap: Spacing.md },
  quickButton: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 2,
  },
  quickSub: { color: Colors.textMuted, fontSize: 12 },
  quickTitle: { color: Colors.text, fontWeight: '800', fontSize: 14 },
  pressed: { opacity: 0.7 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  title: { color: Colors.text, fontSize: 30, fontWeight: '900', letterSpacing: 2 },
  loader: { marginTop: Spacing.xxl },
  errorBox: { alignItems: 'center', gap: Spacing.sm, marginTop: Spacing.xl },
  error: { color: Colors.accent, textAlign: 'center' },
  link: { color: Colors.text, fontWeight: '700', textDecorationLine: 'underline' },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  section: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timerLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  timerText: { fontSize: 15, color: Colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  cell: { width: '47.8%' },
  unknown: {
    flex: 1,
    minHeight: 150,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  muted: { color: Colors.textMuted, fontSize: 13, textAlign: 'center' },
  links: { gap: Spacing.md },
  linkCard: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: 4,
  },
  nightLink: { borderColor: Colors.accent },
  linkTitle: { color: Colors.text, fontWeight: '900', letterSpacing: 1.5 },
});
