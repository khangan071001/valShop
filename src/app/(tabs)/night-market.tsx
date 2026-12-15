import { router } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeRiotError } from '@/api/riotClient';
import { CountdownPill } from '@/components/CountdownPill';
import { LoginGate } from '@/components/LoginGate';
import { NightMarketCard } from '@/components/NightMarketCard';
import { NightMarketNewsCard } from '@/components/NightMarketNewsCard';
import { Skeleton } from '@/components/ui/Skeleton';
import { EmptyState, ErrorState } from '@/components/ui/StateView';
import { VpSummary } from '@/components/VpCalc';
import { CURRENCY } from '@/constants/currencies';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAppearanceStats } from '@/services/appearanceStats';
import { getSkinByLevelUuid, useAssetIndex } from '@/services/assetMapper';
import { useShopResetHandler, useStorefront, useWallet } from '@/services/riotQueries';
import { appStorage, readJSON, writeJSON } from '@/services/storage';

const REVEALED_KEY = 'nightMarket.revealed';

/** Save revealed cards (by BonusOfferID) so the state persists when the app is reopened. */
function useRevealed() {
  const [revealed, setRevealed] = useState<string[]>(() => {
    const saved = readJSON<unknown>(appStorage, REVEALED_KEY);
    return Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : [];
  });
  const reveal = useCallback((ids: string[]) => {
    setRevealed((prev) => {
      const next = Array.from(new Set([...prev, ...ids])).slice(-60);
      writeJSON(appStorage, REVEALED_KEY, next);
      return next;
    });
  }, []);
  const reset = useCallback(() => {
    writeJSON(appStorage, REVEALED_KEY, []);
    setRevealed([]);
  }, []);
  return { revealed, reveal, reset };
}

function NightMarketContent() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const storefront = useStorefront();
  const wallet = useWallet();
  const onReset = useShopResetHandler();
  const { revealed, reveal, reset } = useRevealed();
  // How many times this skin appeared in the REGULAR daily shop (history across all accounts) — helps decide whether to buy at the discount.
  const appearance = useAppearanceStats();
  const dailyNote = (levelUuid: string) => {
    const s = appearance.bySkin.get(levelUuid);
    if (s && s.daily > 0) return t('Shop thường: đã ra {n} lần', { n: s.daily });
    return appearance.trackedDays >= 7 ? t('🆕 Chưa từng ra shop thường') : undefined;
  };

  if (storefront.isPending) return <NightMarketSkeleton />;
  if (storefront.isError && !storefront.data) {
    return (
      <View style={styles.center}>
        <ErrorState message={describeRiotError(storefront.error)} onRetry={() => storefront.refetch()} />
      </View>
    );
  }

  const bonus = storefront.data.BonusStore;
  if (!bonus || bonus.BonusStoreOffers.length === 0) {
    return (
      <ScrollView
        contentContainerStyle={styles.closed}
        refreshControl={
          <RefreshControl refreshing={storefront.isRefetching} onRefresh={() => {
              storefront.refetch();
            }}
            tintColor={Colors.accent} />
        }>
        <EmptyState
          icon="☾"
          title={t('CHỢ ĐÊM ĐANG ĐÓNG')}
          body={t('Chợ Đêm chỉ mở vài lần mỗi năm. App sẽ hiển thị ngay khi Riot mở lại.')}
        />
        {/* Riot has posted an announcement for the next one → expected date + countdown. */}
        <NightMarketNewsCard />
      </ScrollView>
    );
  }

  const offers = bonus.BonusStoreOffers;
  const unrevealed = offers.filter((o) => !revealed.includes(o.BonusOfferID)).map((o) => o.BonusOfferID);
  const balance = wallet.data?.VP;
  const total = offers.reduce((sum, o) => sum + (o.DiscountCosts[CURRENCY.VP] ?? 0), 0);
  const savings = offers.reduce(
    (sum, o) => sum + (o.Offer.Cost[CURRENCY.VP] ?? 0) - (o.DiscountCosts[CURRENCY.VP] ?? 0),
    0,
  );
  const maxDiscount = Math.max(0, ...offers.map((o) => o.DiscountPercent));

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
      <CountdownPill
        label={t('CHỢ ĐÊM')}
        caption={t('Kết thúc sau')}
        endAt={storefront.dataUpdatedAt + bonus.BonusStoreRemainingDurationInSeconds * 1000}
        onExpire={onReset}
      />

      <View style={styles.headerRow}>
        <Text style={styles.progress}>
          {t('Đã lật {n}/{total}', { n: offers.length - unrevealed.length, total: offers.length })}
          {maxDiscount > 0 ? t(' · giảm đến {p}%', { p: maxDiscount }) : ''}
        </Text>
        {unrevealed.length > 0 && (
          <Pressable
            onPress={() => reveal(unrevealed)}
            style={({ pressed }) => [styles.revealAll, pressed && styles.pressed]}>
            <Text style={styles.revealAllText}>{t('Lật tất cả')}</Text>
          </Pressable>
        )}
        {__DEV__ && unrevealed.length < offers.length && (
          <Pressable onPress={reset} style={({ pressed }) => [styles.revealAll, pressed && styles.pressed]}>
            <Text style={styles.revealAllText}>Úp lại (Dev)</Text>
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
                balance={balance}
                revealed={revealed.includes(o.BonusOfferID)}
                note={dailyNote(levelUuid)}
                onReveal={() => reveal([o.BonusOfferID])}
                onOpen={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: levelUuid } })}
              />
            </View>
          );
        })}
      </View>

      {balance !== undefined && total > 0 && (
        <VpSummary balance={balance} total={total} count={offers.length} savings={savings} />
      )}
    </ScrollView>
  );
}

/** Placeholder matching the Night Market layout while loading. */
function NightMarketSkeleton() {
  return (
    <View style={styles.content}>
      <Skeleton height={56} />
      <View style={styles.grid}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <Skeleton key={i} height={236} width="47.8%" />
        ))}
      </View>
    </View>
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
  title: { ...Type.display, paddingHorizontal: Spacing.lg, paddingTop: Spacing.lg },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  closed: { flexGrow: 1, justifyContent: 'center', padding: Spacing.lg, gap: Spacing.lg },
  headerRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: Spacing.sm },
  progress: { ...Type.caption, flexShrink: 1 },
  revealAll: {
    borderWidth: 1,
    borderColor: Colors.accent,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  revealAllText: { color: Colors.accent, fontWeight: '800', fontSize: 13, letterSpacing: 1 },
  pressed: { opacity: 0.8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md },
  cell: { width: '47.8%' },
});
