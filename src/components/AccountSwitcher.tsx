import { router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { FREE_ACCOUNT_LIMIT, useProStore } from '@/services/pro';
import { useAuthStore } from '@/store/useAuthStore';

/** Thanh chuyển nhanh giữa các tài khoản Riot đã đăng nhập + nút thêm tài khoản. */
export function AccountSwitcher() {
  const t = useT();
  const accounts = useAuthStore((s) => s.accounts);
  const activePuuid = useAuthStore((s) => s.activePuuid);
  const switchAccount = useAuthStore((s) => s.switchAccount);
  const isPro = useProStore((s) => s.isPro);
  const all = Object.values(accounts).sort((a, b) => a.addedAt - b.addedAt);
  // Hết Pro (hoàn tiền…) mà còn > FREE_ACCOUNT_LIMIT tài khoản: chỉ dùng được các tài khoản thêm sớm nhất,
  // các tài khoản còn lại vẫn được giữ (có Pro lại là dùng tiếp).
  const list = isPro ? all : all.slice(0, FREE_ACCOUNT_LIMIT);
  const lockedCount = all.length - list.length;
  const activeAllowed = list.some((a) => a.puuid === activePuuid);
  const fallback = list[0]?.puuid;
  useEffect(() => {
    if (!activeAllowed && fallback) switchAccount(fallback);
  }, [activeAllowed, fallback, switchAccount]);

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {list.map((a) => {
        const active = a.puuid === activePuuid;
        return (
          <Pressable
            key={a.puuid}
            onPress={() => switchAccount(a.puuid)}
            style={[styles.chip, active && styles.chipActive]}>
            <Text style={[styles.name, active && styles.nameActive]} numberOfLines={1}>
              {a.gameName ?? t('Người chơi')}
            </Text>
            <Text style={styles.meta}>
              #{a.tagLine ?? '----'} · {a.shard.toUpperCase()}
            </Text>
          </Pressable>
        );
      })}
      {lockedCount > 0 && (
        <Pressable onPress={() => router.push('/pro')} style={[styles.chip, styles.add]}>
          <Text style={styles.addText}>{t('🔒 +{n} tài khoản', { n: lockedCount })}</Text>
          <Text style={styles.meta}>Pro</Text>
        </Pressable>
      )}
      <Pressable onPress={() => router.push('/login')} style={[styles.chip, styles.add]}>
        <Text style={styles.addText}>{t('＋ Thêm')}</Text>
      </Pressable>
      <View style={styles.spacer} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: Spacing.sm, alignItems: 'stretch' },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    maxWidth: 170,
    justifyContent: 'center',
  },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  name: { color: Colors.text, fontWeight: '800', fontSize: 14 },
  nameActive: { color: Colors.accent },
  meta: { color: Colors.textMuted, fontSize: 11 },
  add: { borderStyle: 'dashed', alignItems: 'center' },
  addText: { color: Colors.text, fontWeight: '700' },
  spacer: { width: Spacing.sm },
});
