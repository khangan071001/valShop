import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeRiotError } from '@/api/riotClient';
import { CountdownTimer } from '@/components/CountdownTimer';
import { LoginGate } from '@/components/LoginGate';
import { NightMarketCard } from '@/components/NightMarketCard';
import { CURRENCY } from '@/constants/currencies';
import { Colors, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { getSkinByLevelUuid, useAssetIndex } from '@/services/assetMapper';
import { useShopResetHandler, useStorefront } from '@/services/riotQueries';
import { appStorage, readJSON, writeJSON } from '@/services/storage';

const REVEALED_KEY = 'nightMarket.revealed';

/** Lưu các thẻ đã lật (theo BonusOfferID) để mở lại app vẫn giữ trạng thái. */
function useRevealed() {
  const [revealed, setRevealed] = useState<string[]>(() => readJSON<string[]>(appStorage, REVEALED_KEY) ?? []);
  const reveal = useCallback((ids: string[]) => {
    setRevealed((prev) => {
      const next = Array.from(new Set([...prev, ...ids])).slice(-60);
      writeJSON(appStorage, REVEALED_KEY, next);
      return next;
    });
  }, []);
  return { revealed, reveal };
}

function NightMarketContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const storefront = useStorefront();
  const onReset = useShopResetHandler();
  const { revealed, reveal } = useRevealed();

  if (storefront.isPending) {
    return <ActivityIndicator color={Colors.accent} size="large" style={styles.loader} />;
  }
  if (storefront.isError) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{describeRiotError(storefront.error)}</Text>
        <Pressable onPress={() => storefront.refetch()}>
          <Text style={styles.link}>{t('Thử lại')}</Text>
        </Pressable>
      </View>
    );
  }

  const bonus = storefront.data.BonusStore;
  if (!bonus || bonus.BonusStoreOffers.length === 0) {
    return (
      <View style={styles.center}>
        <Text style={styles.closedTitle}>{t('CHỢ ĐÊM ĐANG ĐÓNG')}</Text>
        <Text style={styles.muted}>{t('Chợ Đêm chỉ mở vài lần mỗi năm. App sẽ hiển thị ngay khi Riot mở lại.')}</Text>
      </View>
    );
  }

  const offers = bonus.BonusStoreOffers;
  const unrevealed = offers.filter((o) => !revealed.includes(o.BonusOfferID)).map((o) => o.BonusOfferID);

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
        <View style={styles.timer}>
          <Text style={styles.timerLabel}>{t('KẾT THÚC SAU')}</Text>
          <CountdownTimer
            endAt={storefront.dataUpdatedAt + bonus.BonusStoreRemainingDurationInSeconds * 1000}
            onExpire={onReset}
            style={styles.timerText}
          />
        </View>
        {unrevealed.length > 0 && (
          <Pressable onPress={() => reveal(unrevealed)}>
            <Text style={styles.link}>{t('Lật tất cả')}</Text>
          </Pressable>
        )}
      </View>

      <View style={styles.grid}>
        {offers.map((o) => {
          const levelUuid = o.Offer.Rewards[0]?.ItemID ?? o.Offer.OfferID;
          return (
            <View key={o.BonusOfferID} style={styles.cell}>
              <NightMarketCard
                skin={getSkinByLevelUuid(levelUuid, index)}
                skinLevelUuid={levelUuid}
                basePrice={o.Offer.Cost[CURRENCY.VP] ?? 0}
                discountedPrice={o.DiscountCosts[CURRENCY.VP] ?? 0}
                discountPercent={o.DiscountPercent}
                revealed={revealed.includes(o.BonusOfferID)}
                onReveal={() => reveal([o.BonusOfferID])}
                onOpen={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })}
              />
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

export default function NightMarketScreen() {
  const t = useT();
  return (
    <LoginGate title={t('Chợ Đêm')}>
      <SafeAreaView style={styles.safe} edges={['top']}>
        <Text style={styles.title}>{t('CHỢ ĐÊM')}</Text>
        <NightMarketContent />
      </SafeAreaView>
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  title: {
    color: Colors.text,
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 2,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  loader: { marginTop: Spacing.xxl },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xxl, gap: Spacing.md },
  closedTitle: { color: Colors.text, fontSize: 18, fontWeight: '900', letterSpacing: 1.5 },
  muted: { color: Colors.textMuted, fontSize: 14, textAlign: 'center' },
  error: { color: Colors.accent, textAlign: 'center' },
  link: { color: Colors.text, fontWeight: '700', textDecorationLine: 'underline' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  timer: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  timerLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '700' },
  timerText: { fontSize: 15, color: Colors.accent },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  cell: { width: '47.8%' },
});
