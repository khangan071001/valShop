import { router } from 'expo-router';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeRiotError } from '@/api/riotClient';
import { AccountSwitcher } from '@/components/AccountSwitcher';
import { CollectionCard } from '@/components/CollectionCard';
import { CollectionValueCard } from '@/components/CollectionValueCard';
import { LoadoutGrid } from '@/components/LoadoutGrid';
import { LoginGate } from '@/components/LoginGate';
import { ProfileHeader } from '@/components/ProfileHeader';
import { GoalCard } from '@/components/GoalCard';
import { StreakCard } from '@/components/StreakCard';
import { RankCard } from '@/components/RankCard';
import { MmrEstimateCard } from '@/components/MmrEstimateCard';
import { RRHistoryCard } from '@/components/RRHistoryCard';
import { SectionHeader } from '@/components/ui/SectionHeader';
import { Skeleton } from '@/components/ui/Skeleton';
import { StatTile } from '@/components/ui/StatTile';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useOwnedItems } from '@/services/ownedItems';
import { useLoadout, useMMR, useRRHistory, useWallet } from '@/services/riotQueries';
import { useAuthStore } from '@/store/useAuthStore';
import { useProStore } from '@/services/pro';

function ProfileContent() {
  const t = useT();
  const locale = useLocale();
  const accountCount = useAuthStore((s) => Object.keys(s.accounts).length);
  const wallet = useWallet();
  const mmr = useMMR();
  const loadout = useLoadout();
  const owned = useOwnedItems();
  const rrHistory = useRRHistory();
  const isPro = useProStore((s) => s.isPro);

  const refreshing = wallet.isRefetching || mmr.isRefetching || loadout.isRefetching || owned.isRefetching || rrHistory.isRefetching;
  const refresh = () => {
    wallet.refetch();
    mmr.refetch();
    loadout.refetch();
    owned.refetch();
    // refetch() ignores `enabled` → guard manually so the free tier doesn't call the RR progress API (a Pro feature).
    if (isPro) rrHistory.refetch();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.accent} />}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t('HỒ SƠ')}</Text>
          <Pressable
            onPress={() => router.push('/settings')}
            hitSlop={10}
            style={({ pressed }) => [styles.settingsButton, pressed && styles.pressed]}>
            <Text style={styles.settingsText}>{t('⚙ Cài đặt')}</Text>
          </Pressable>
        </View>

        <ProfileHeader />
        {accountCount > 0 && <AccountSwitcher />}

        <View style={styles.card}>
          <SectionHeader label="RANK" />
          <RankCard />
        </View>

        <View style={styles.card}>
          <SectionHeader label={t('TIẾN TRÌNH RR')} />
          <RRHistoryCard />
        </View>

        <View style={styles.card}>
          <SectionHeader label={t('ƯỚC TÍNH MMR (ELO)')} />
          <MmrEstimateCard />
        </View>

        <View style={styles.section}>
          <SectionHeader label={t('VÍ')} />
          {wallet.isPending ? (
            <View style={styles.row}>
              <Skeleton height={78} style={styles.flex} />
              <Skeleton height={78} style={styles.flex} />
              <Skeleton height={78} style={styles.flex} />
            </View>
          ) : wallet.isError && !wallet.data ? (
            <Text style={styles.error}>{describeRiotError(wallet.error)}</Text>
          ) : (
            <View style={styles.row}>
              <StatTile label="VP" value={wallet.data.VP.toLocaleString(locale)} />
              <StatTile label="RP" value={wallet.data.RP.toLocaleString(locale)} />
              <StatTile label="KC" value={wallet.data.KC.toLocaleString(locale)} />
            </View>
          )}
        </View>

        <StreakCard />

        <GoalCard />

        <View style={styles.row}>
          <Pressable
            style={({ pressed }) => [styles.linkCard, pressed && styles.pressed]}
            onPress={() => router.push('/matches')}>
            <Text style={styles.linkIcon}>⌖</Text>
            <Text style={styles.linkTitle}>{t('LỊCH SỬ ĐẤU')}</Text>
            <Text style={styles.muted}>{t('KDA, bản đồ, đặc vụ ›')}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.linkCard, pressed && styles.pressed]}
            onPress={() => router.push('/contracts')}>
            <Text style={styles.linkIcon}>✦</Text>
            <Text style={styles.linkTitle}>BATTLE PASS</Text>
            <Text style={styles.muted}>{t('Cấp độ & nhiệm vụ ›')}</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <Pressable
            style={({ pressed }) => [styles.linkCard, pressed && styles.pressed]}
            onPress={() => router.push('/tools')}>
            <Text style={styles.linkIcon}>✛</Text>
            <Text style={styles.linkTitle}>{t('CHUỘT & TÂM NGẮM')}</Text>
            <Text style={styles.muted}>{t('Tính eDPI, cm/360, quy đổi độ nhạy, tạo mã crosshair ›')}</Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [styles.linkCard, pressed && styles.pressed]}
            onPress={() => router.push('/recap')}>
            <Text style={styles.linkIcon}>📅</Text>
            <Text style={styles.linkTitle}>{t('TỔNG KẾT THÁNG')}</Text>
            <Text style={styles.muted}>{t('Shop, trận đấu, chia sẻ ảnh ›')}</Text>
          </Pressable>
        </View>
        <View style={styles.row}>
          <Pressable
            style={({ pressed }) => [styles.linkCard, pressed && styles.pressed]}
            onPress={() => router.push('/poster')}>
            <Text style={styles.linkIcon}>🖼️</Text>
            <Text style={styles.linkTitle}>{t('POSTER KHOE SKIN')}</Text>
            <Text style={styles.muted}>{t('Trang bị hoặc kho skin, nhiều mẫu màu ›')}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <SectionHeader label={t('BỘ SƯU TẬP SKIN')} />
          <CollectionCard />
        </View>

        <CollectionValueCard />

        <View style={styles.card}>
          <SectionHeader label={t('TRANG BỊ HIỆN TẠI')} />
          <LoadoutGrid />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function ProfileScreen() {
  const t = useT();
  return (
    <LoginGate title={t('Hồ sơ')}>
      <ProfileContent />
    </LoginGate>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 3 },
  flex: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: Type.display,
  settingsButton: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  settingsText: { color: Colors.text, fontWeight: '700' },
  pressed: { opacity: 0.8 },
  section: { gap: Spacing.sm },
  row: { flexDirection: 'row', gap: Spacing.sm },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  muted: { ...Type.caption, fontSize: 12 },
  error: { color: Colors.accent, fontSize: 14 },
  linkCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  linkIcon: { color: Colors.accent, fontSize: 22 },
  linkTitle: { ...Type.body, fontWeight: '900', letterSpacing: 1 },
});
