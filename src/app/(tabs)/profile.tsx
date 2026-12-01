import { router } from 'expo-router';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { describeRiotError } from '@/api/riotClient';
import { AccountSwitcher } from '@/components/AccountSwitcher';
import { CollectionCard } from '@/components/CollectionCard';
import { LoadoutGrid } from '@/components/LoadoutGrid';
import { LoginGate } from '@/components/LoginGate';
import { RankCard } from '@/components/RankCard';
import { SHARD_LABEL } from '@/constants/riotHeaders';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useLocale, useT } from '@/i18n';
import { useOwnedItems } from '@/services/ownedItems';
import { useLoadout, useMMR, useWallet } from '@/services/riotQueries';
import { useAuthStore } from '@/store/useAuthStore';

function ProfileContent() {
  const t = useT();
  const gameName = useAuthStore((s) => s.gameName);
  const tagLine = useAuthStore((s) => s.tagLine);
  const shard = useAuthStore((s) => s.shard);
  const wallet = useWallet();
  const mmr = useMMR();
  const loadout = useLoadout();
  const owned = useOwnedItems();

  const refreshing = wallet.isRefetching || mmr.isRefetching || loadout.isRefetching || owned.isRefetching;
  const refresh = () => {
    wallet.refetch();
    mmr.refetch();
    loadout.refetch();
    owned.refetch();
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={Colors.accent} />}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>{t('HỒ SƠ')}</Text>
          <Pressable onPress={() => router.push('/settings')} hitSlop={10} style={styles.settingsButton}>
            <Text style={styles.settingsText}>{t('⚙ Cài đặt')}</Text>
          </Pressable>
        </View>

        <AccountSwitcher />

        <View style={styles.links}>
          <Pressable style={styles.linkCard} onPress={() => router.push('/matches')}>
            <Text style={styles.linkTitle}>{t('LỊCH SỬ ĐẤU')}</Text>
            <Text style={styles.muted}>{t('KDA, bản đồ, đặc vụ ›')}</Text>
          </Pressable>
          <Pressable style={styles.linkCard} onPress={() => router.push('/contracts')}>
            <Text style={styles.linkTitle}>BATTLE PASS</Text>
            <Text style={styles.muted}>{t('Cấp độ & nhiệm vụ ›')}</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={styles.riotId}>
            {gameName ?? t('Người chơi')}
            <Text style={styles.tag}> #{tagLine ?? '----'}</Text>
          </Text>
          <Text style={styles.muted}>{t(SHARD_LABEL[shard])}</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>RANK</Text>
          <RankCard />
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>{t('VÍ')}</Text>
          {wallet.isPending ? (
            <ActivityIndicator color={Colors.accent} />
          ) : wallet.isError ? (
            <Text style={styles.error}>{describeRiotError(wallet.error)}</Text>
          ) : (
            <View style={styles.walletRow}>
              <Balance label="VP" value={wallet.data.VP} />
              <Balance label="RP" value={wallet.data.RP} />
              <Balance label="KC" value={wallet.data.KC} />
            </View>
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>{t('BỘ SƯU TẬP SKIN')}</Text>
          <CollectionCard />
        </View>

        <View style={styles.card}>
          <Text style={styles.section}>{t('TRANG BỊ HIỆN TẠI')}</Text>
          <LoadoutGrid />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Balance({ label, value }: { label: string; value: number }) {
  const locale = useLocale();
  return (
    <View style={styles.balance}>
      <Text style={styles.balanceValue}>{value.toLocaleString(locale)}</Text>
      <Text style={styles.muted}>{label}</Text>
    </View>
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
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { color: Colors.text, fontSize: 30, fontWeight: '900', letterSpacing: 2 },
  settingsButton: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  settingsText: { color: Colors.text, fontWeight: '700' },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.lg,
    gap: Spacing.sm,
  },
  riotId: { color: Colors.text, fontSize: 22, fontWeight: '900' },
  tag: { color: Colors.textMuted, fontWeight: '600' },
  muted: { color: Colors.textMuted, fontSize: 13 },
  section: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  error: { color: Colors.accent, fontSize: 14 },
  walletRow: { flexDirection: 'row', justifyContent: 'space-between' },
  balance: { alignItems: 'center', flex: 1 },
  links: { flexDirection: 'row', gap: Spacing.md },
  linkCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: 4,
  },
  linkTitle: { color: Colors.text, fontWeight: '900', letterSpacing: 1 },
  balanceValue: { color: Colors.text, fontSize: 20, fontWeight: '900' },
});
