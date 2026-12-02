import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { ProBadge } from '@/components/ProUpsell';
import { VpNeedLine } from '@/components/VpCalc';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { useWallet } from '@/services/riotQueries';
import { useShopHistory } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';
import { useGoalStore } from '@/store/useGoalStore';

/** Giá gần nhất skin xuất hiện trong shop / Chợ Đêm của bạn (null nếu chưa từng thấy). */
function useLastSeenPrice(levelUuid: string): number | null {
  const puuid = useAuthStore((s) => s.puuid);
  const snapshots = useShopHistory(puuid);
  return useMemo(() => {
    for (const snap of snapshots) {
      const offer =
        snap.offers.find((o) => o.levelUuid === levelUuid) ?? snap.nightMarket?.find((o) => o.levelUuid === levelUuid);
      if (offer) return offer.price;
    }
    return null;
  }, [snapshots, levelUuid]);
}

/**
 * Nút "Đặt làm mục tiêu" ở trang chi tiết skin (Pro).
 * Giá lấy từ lịch sử shop; nếu skin chưa từng xuất hiện thì người dùng nhập giá VP.
 */
export function GoalButton({ levelUuid }: { levelUuid: string }) {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const goal = useGoalStore((s) => s.goal);
  const setGoal = useGoalStore((s) => s.setGoal);
  const clearGoal = useGoalStore((s) => s.clearGoal);
  const seenPrice = useLastSeenPrice(levelUuid);
  const [asking, setAsking] = useState(false);
  const [input, setInput] = useState('');

  const isGoal = goal?.levelUuid === levelUuid;

  const save = (price: number) => {
    setGoal({ levelUuid, price, setAt: Date.now() });
    setAsking(false);
  };

  const onPress = () => {
    if (!isPro) return router.push('/pro');
    if (isGoal) return clearGoal();
    if (seenPrice) return save(seenPrice);
    setAsking(true);
  };

  const typed = Number(input.replace(/\D/g, ''));

  return (
    <View style={styles.goalBox}>
      <Pressable onPress={onPress} style={({ pressed }) => [styles.goalBtn, isGoal && styles.goalBtnActive, pressed && styles.pressed]}>
        <Text style={[styles.goalBtnText, isGoal && styles.goalBtnTextActive]}>
          {isGoal ? t('🎯 Đang là mục tiêu · bỏ') : t('🎯 Đặt làm mục tiêu mua')}
        </Text>
        {!isPro && <ProBadge />}
      </Pressable>
      {asking && (
        <View style={styles.ask}>
          <Text style={styles.caption}>{t('Skin này chưa xuất hiện trong shop của bạn. Nhập giá VP (xem trong game):')}</Text>
          <View style={styles.askRow}>
            <TextInput
              value={input}
              onChangeText={setInput}
              keyboardType="number-pad"
              placeholder="1775"
              placeholderTextColor={Colors.textDim}
              style={styles.input}
            />
            <Pressable
              disabled={!typed}
              onPress={() => save(typed)}
              style={({ pressed }) => [styles.saveBtn, !typed && styles.disabled, pressed && styles.pressed]}>
              <Text style={styles.saveText}>{t('LƯU')}</Text>
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

/** Thẻ "MỤC TIÊU" ở Hồ sơ: tiến độ số dư VP so với giá skin mục tiêu. */
export function GoalCard() {
  const t = useT();
  const goal = useGoalStore((s) => s.goal);
  const clearGoal = useGoalStore((s) => s.clearGoal);
  const isPro = useProStore((s) => s.isPro);
  const { data: index } = useAssetIndex();
  const wallet = useWallet();

  if (!isPro || !goal) return null;
  const skin = index?.skinsByLevel[goal.levelUuid];
  const balance = wallet.data?.VP;
  const progress = balance === undefined ? 0 : Math.min(1, balance / goal.price);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.label}>{t('🎯 MỤC TIÊU')}</Text>
        <Pressable onPress={clearGoal} hitSlop={10}>
          <Text style={styles.remove}>{t('Bỏ')}</Text>
        </Pressable>
      </View>
      <Pressable
        onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: goal.levelUuid } })}
        style={({ pressed }) => [styles.body, pressed && styles.pressed]}>
        {skin?.levels[0]?.displayIcon ?? skin?.displayIcon ? (
          <Image
            source={skin?.levels[0]?.displayIcon ?? skin?.displayIcon ?? undefined}
            style={styles.image}
            contentFit="contain"
            cachePolicy="memory-disk"
          />
        ) : null}
        <View style={styles.info}>
          <Text style={styles.name} numberOfLines={1}>
            {skin?.displayName ?? t('Skin')}
          </Text>
          <CurrencyAmount currency="VP" amount={goal.price} size={16} />
        </View>
        {balance !== undefined ? <VpNeedLine price={goal.price} balance={balance} /> : null}
      </Pressable>
      <View style={styles.bar}>
        <View
          style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: progress >= 1 ? Colors.win : Colors.accent }]}
        />
      </View>
      <Text style={styles.caption}>
        {balance === undefined
          ? t('Đang tải số dư…')
          : t('{have} / {need} VP ({pct}%)', {
              have: balance.toLocaleString('vi-VN'),
              need: goal.price.toLocaleString('vi-VN'),
              pct: Math.floor(progress * 100),
            })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  goalBox: { gap: Spacing.sm },
  goalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  goalBtnActive: { borderColor: Colors.win, backgroundColor: Colors.win + '22' },
  goalBtnText: { color: Colors.text, fontWeight: '800', fontSize: 13 },
  goalBtnTextActive: { color: Colors.win },
  ask: { gap: Spacing.sm },
  askRow: { flexDirection: 'row', gap: Spacing.sm },
  input: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    color: Colors.text,
    fontSize: 16,
    fontWeight: '800',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
  },
  saveBtn: { backgroundColor: Colors.accent, borderRadius: Radius.sm, paddingHorizontal: Spacing.lg, justifyContent: 'center' },
  saveText: { color: Colors.white, fontWeight: '900', letterSpacing: 1 },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.8 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { ...Type.label },
  remove: { color: Colors.textMuted, fontWeight: '700', textDecorationLine: 'underline' },
  body: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  image: { width: 90, height: 40 },
  info: { flex: 1, gap: 4 },
  name: { ...Type.subtitle, fontSize: 15 },
  bar: { height: 8, borderRadius: 4, backgroundColor: Colors.surfaceAlt, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  caption: { ...Type.caption, fontSize: 12 },
});
