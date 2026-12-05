import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { CurrencyAmount } from '@/components/CurrencyAmount';
import { ProBadge } from '@/components/ProUpsell';
import { VpNeedLine, VpSummary } from '@/components/VpCalc';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useProStore } from '@/services/pro';
import { useWallet } from '@/services/riotQueries';
import { useShopHistory } from '@/services/shopHistory';
import { useAuthStore } from '@/store/useAuthStore';
import { MAX_GOALS, useGoalStore } from '@/store/useGoalStore';

/**
 * Most recent price at which the skin appeared in your daily shop (null if never seen).
 * Does NOT use Night Market prices: those are discounted, so the goal would be costed lower than reality once the Night Market ends.
 */
function useLastSeenPrice(levelUuid: string): number | null {
  const puuid = useAuthStore((s) => s.puuid);
  const snapshots = useShopHistory(puuid);
  return useMemo(() => {
    for (const snap of snapshots) {
      const offer = snap.offers.find((o) => o.levelUuid === levelUuid);
      if (offer) return offer.price;
    }
    return null;
  }, [snapshots, levelUuid]);
}

/**
 * "Add to goals" button on the skin detail page (Pro).
 * Price comes from shop history; if the skin has never appeared, the user enters the VP price.
 */
export function GoalButton({ levelUuid }: { levelUuid: string }) {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  const isGoal = useGoalStore((s) => s.goals.some((g) => g.levelUuid === levelUuid));
  const addGoal = useGoalStore((s) => s.addGoal);
  const removeGoal = useGoalStore((s) => s.removeGoal);
  const seenPrice = useLastSeenPrice(levelUuid);
  const [asking, setAsking] = useState(false);
  const [input, setInput] = useState('');

  const save = (price: number) => {
    if (!addGoal({ levelUuid, price, setAt: Date.now() })) {
      Alert.alert(t('Đã đủ mục tiêu'), t('Bạn có tối đa {n} mục tiêu. Bỏ bớt một mục tiêu ở Hồ sơ rồi thử lại.', { n: MAX_GOALS }));
      return;
    }
    setAsking(false);
  };

  const onPress = () => {
    if (!isPro) return router.push('/pro');
    if (isGoal) return removeGoal(levelUuid);
    if (seenPrice) return save(seenPrice);
    setAsking(true);
  };

  // Valid VP price: finite number, at most 100,000 (pasting a long digit string yields Infinity → saved as null and breaks Profile).
  const parsedPrice = Number(input.replace(/\D/g, ''));
  const typed = Number.isFinite(parsedPrice) && parsedPrice <= 100_000 ? parsedPrice : 0;

  return (
    <View style={styles.goalBox}>
      <Pressable onPress={onPress} style={({ pressed }) => [styles.goalBtn, isGoal && styles.goalBtnActive, pressed && styles.pressed]}>
        <Text style={[styles.goalBtnText, isGoal && styles.goalBtnTextActive]}>
          {isGoal ? t('🎯 Đang là mục tiêu · bỏ') : t('🎯 Thêm vào mục tiêu mua')}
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

/** "GOALS" card on Profile: skins you want to buy, how many your balance covers, and the cheapest VP pack to buy them all. */
export function GoalCard() {
  const t = useT();
  const goals = useGoalStore((s) => s.goals);
  const removeGoal = useGoalStore((s) => s.removeGoal);
  const isPro = useProStore((s) => s.isPro);
  const { data: index } = useAssetIndex();
  const wallet = useWallet();
  const balance = wallet.data?.VP;

  // Cheapest first: the right buying order to get the most skins with the current balance.
  const sorted = useMemo(() => [...goals].sort((a, b) => a.price - b.price), [goals]);
  const total = sorted.reduce((s, g) => s + g.price, 0);
  const affordable = useMemo(() => {
    if (balance === undefined) return 0;
    let spent = 0;
    let n = 0;
    for (const g of sorted) {
      if (spent + g.price > balance) break;
      spent += g.price;
      n++;
    }
    return n;
  }, [sorted, balance]);

  if (!isPro || goals.length === 0) return null;
  const progress = balance === undefined ? 0 : Math.min(1, balance / total);

  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Text style={styles.label}>{t('🎯 MỤC TIÊU ({n})', { n: goals.length })}</Text>
        {balance !== undefined && (
          <Text style={[styles.summary, affordable === goals.length && styles.good]}>
            {t('Mua được {n}/{total}', { n: affordable, total: goals.length })}
          </Text>
        )}
      </View>

      {sorted.map((g) => {
        const skin = index?.skinsByLevel[g.levelUuid];
        const image = skin?.levels[0]?.displayIcon ?? skin?.displayIcon;
        return (
          <View key={g.levelUuid} style={styles.row}>
            <Pressable
              onPress={() => router.push({ pathname: '/skin/[uuid]', params: { uuid: g.levelUuid } })}
              style={({ pressed }) => [styles.body, pressed && styles.pressed]}>
              {image ? <Image source={image} style={styles.image} contentFit="contain" cachePolicy="memory-disk" /> : <View style={styles.image} />}
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>
                  {skin?.displayName ?? t('Skin')}
                </Text>
                <CurrencyAmount currency="VP" amount={g.price} size={14} />
              </View>
              {balance !== undefined ? <VpNeedLine price={g.price} balance={balance} /> : null}
            </Pressable>
            <Pressable onPress={() => removeGoal(g.levelUuid)} hitSlop={10} accessibilityLabel={t('Bỏ')}>
              <Text style={styles.remove}>✕</Text>
            </Pressable>
          </View>
        );
      })}

      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: progress >= 1 ? Colors.win : Colors.accent }]} />
      </View>

      {goals.length > 1 && balance !== undefined && (
        <VpSummary balance={balance} total={total} count={goals.length} />
      )}
      {balance === undefined && <Text style={styles.caption}>{t('Đang tải số dư…')}</Text>}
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
  summary: { color: Colors.textMuted, fontWeight: '800', fontSize: 12 },
  good: { color: Colors.win },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  remove: { color: Colors.textMuted, fontSize: 16, fontWeight: '800', paddingHorizontal: 4 },
  image: { width: 80, height: 36 },
  info: { flex: 1, gap: 2 },
  name: { ...Type.subtitle, fontSize: 14 },
  bar: { height: 8, borderRadius: 4, backgroundColor: Colors.surfaceAlt, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4 },
  caption: { ...Type.caption, fontSize: 12 },
});
