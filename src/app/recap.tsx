import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import { useMemo, useRef, useState, type ComponentRef } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';

import { EmptyState } from '@/components/ui/StateView';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { formatNumber, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { ProUpsell } from '@/components/ProUpsell';
import { FREE_HISTORY_DAYS, useProStore } from '@/services/pro';
import { shopDateKey } from '@/services/shopHistory';
import { availableMonths, buildRecap } from '@/services/recap';
import { useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';

const label = (month: string) => {
  const [y, m] = month.split('-');
  return `${Number(m)}/${y}`;
};

function Tile({ value, caption }: { value: string; caption: string }) {
  return (
    <View style={styles.tile}>
      <Text style={styles.tileValue}>{value}</Text>
      <Text style={styles.tileCaption}>{caption}</Text>
    </View>
  );
}

/** Monthly recap: shops seen, streak, matches — captured as an image to share. */
export default function RecapScreen() {
  const t = useT();
  const { data: index } = useAssetIndex();
  const accountsMap = useAuthStore((s) => s.accounts);
  const puuid = useAuthStore((s) => s.puuid);
  const wishlist = useWishlistStore((s) => s.skinLevelUuids);
  const accounts = useMemo(() => Object.values(accountsMap), [accountsMap]);
  const isPro = useProStore((s) => s.isPro);
  // The free tier only sees the last FREE_HISTORY_DAYS days → only count data from that point (even within last month).
  const today = shopDateKey();
  const since = isPro
    ? undefined
    : shopDateKey(Date.parse(`${today}T00:00:00Z`) - (FREE_HISTORY_DAYS - 1) * 86_400_000);
  const allMonths = useMemo(() => availableMonths(accounts, puuid), [accounts, puuid]);
  const months = useMemo(
    () => (since ? allMonths.filter((m) => m >= since.slice(0, 7)) : allMonths),
    [allMonths, since],
  );
  const hiddenMonths = allMonths.length - months.length;
  const [picked, setPicked] = useState<string | null>(null);
  const month = picked && months.includes(picked) ? picked : (months[0] ?? null);
  const recap = useMemo(
    () => (month ? buildRecap(month, accounts, puuid, wishlist, since) : null),
    [month, accounts, puuid, wishlist, since],
  );
  const upsell =
    hiddenMonths > 0 ? (
      <ProUpsell
        compact
        title={t('Còn {n} tháng cũ hơn', { n: hiddenMonths })}
        body={t('Bản miễn phí xem {n} ngày gần nhất. Pro xem toàn bộ lịch sử đã lưu.', { n: FREE_HISTORY_DAYS })}
      />
    ) : null;

  const cardRef = useRef<ComponentRef<typeof View>>(null);
  const [capturing, setCapturing] = useState(false);
  const share = async () => {
    if (!cardRef.current || capturing) return;
    setCapturing(true);
    try {
      await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const uri = await captureRef(cardRef as unknown as Parameters<typeof captureRef>[0], {
        format: 'png',
        quality: 0.95,
        result: 'tmpfile',
      });
      setCapturing(false);
      if (!(await Sharing.isAvailableAsync())) throw new Error('unavailable');
      await Sharing.shareAsync(uri, { mimeType: 'image/png', UTI: 'public.png', dialogTitle: t('Tổng kết tháng') });
    } catch {
      Alert.alert(t('Không chia sẻ được'), t('Vui lòng thử lại sau.'));
    } finally {
      setCapturing(false);
    }
  };

  if (!recap || !month) {
    return (
      <View style={styles.center}>
        <EmptyState icon="📅" title={t('CHƯA CÓ DỮ LIỆU')} body={t('Mở app mỗi ngày để có tổng kết tháng.')} />
        {upsell}
      </View>
    );
  }

  const skin = recap.priciest ? index?.skinsByLevel[recap.priciest.levelUuid] : undefined;
  const mt = recap.matches;
  const agent = mt.topAgent ? index?.agents[mt.topAgent.id] : undefined;
  const map = mt.bestMap ? index?.mapsByUrl[mt.bestMap.url] : undefined;
  const winRate = mt.decided ? Math.round((mt.wins / mt.decided) * 100) : null;
  const kd = mt.deaths ? mt.kills / mt.deaths : mt.kills;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      {upsell}
      {months.length > 1 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {months.map((m) => (
            <Pressable key={m} onPress={() => setPicked(m)} style={[styles.chip, m === month && styles.chipActive]}>
              <Text style={[styles.chipText, m === month && styles.chipTextActive]}>{t('Tháng {m}', { m: label(m) })}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      <View ref={cardRef} collapsable={false} style={styles.card}>
        <Text style={styles.kicker}>{t('TỔNG KẾT')}</Text>
        <Text style={styles.title}>{t('THÁNG {m}', { m: label(month) })}</Text>

        {recap.openedDays === 0 && recap.distinctSkins === 0 ? (
          <Text style={styles.muted}>{t('Tháng này app chưa lưu shop nào — chỉ có số liệu trận đấu.')}</Text>
        ) : (
          <View style={styles.tiles}>
            <Tile value={String(recap.openedDays)} caption={t('ngày mở app')} />
            <Tile value={String(recap.distinctSkins)} caption={t('skin đã thấy')} />
            <Tile value={String(recap.favoritesSeen.length)} caption={t('skin yêu thích ra')} />
          </View>
        )}

        {skin && recap.priciest ? (
          <View style={styles.block}>
            <Text style={styles.blockLabel}>{t('💸 SKIN ĐẮT NHẤT TỪNG XUẤT HIỆN')}</Text>
            <View style={styles.row}>
              {skin.levels[0]?.displayIcon ? (
                <Image source={skin.levels[0].displayIcon} style={styles.skinImage} contentFit="contain" cachePolicy="memory-disk" />
              ) : null}
              <View style={styles.flex}>
                <Text style={styles.strong} numberOfLines={1}>
                  {skin.displayName}
                </Text>
                <Text style={styles.muted}>{formatNumber(recap.priciest.price)} VP</Text>
              </View>
            </View>
          </View>
        ) : null}

        {recap.nightMarketDays > 0 && (
          <Text style={styles.line}>{t('🌙 Chợ Đêm mở {n} ngày trong tháng', { n: recap.nightMarketDays })}</Text>
        )}

        <View style={styles.block}>
          <Text style={styles.blockLabel}>{t('⚔️ TRẬN ĐẤU')}</Text>
          {mt.count === 0 ? (
            <Text style={styles.muted}>{t('Chưa có trận nào được lưu trong tháng — mở Lịch sử đấu để tải.')}</Text>
          ) : (
            <>
              <View style={styles.tiles}>
                <Tile value={String(mt.count)} caption={t('trận')} />
                <Tile value={winRate === null ? '—' : `${winRate}%`} caption={t('tỉ lệ thắng')} />
                <Tile value={kd.toFixed(2)} caption="K/D" />
              </View>
              {agent ? (
                <View style={styles.row}>
                  {agent.displayIconSmall ? (
                    <Image source={agent.displayIconSmall} style={styles.agentIcon} cachePolicy="memory-disk" />
                  ) : null}
                  <Text style={styles.line}>
                    {t('Đặc vụ chơi nhiều nhất: {name} ({n} trận)', { name: agent.displayName, n: mt.topAgent!.games })}
                  </Text>
                </View>
              ) : null}
              {map && mt.bestMap ? (
                <Text style={styles.line}>
                  {t('Bản đồ thắng nhiều nhất: {name} ({w}/{g})', {
                    name: map.displayName,
                    w: mt.bestMap.wins,
                    g: mt.bestMap.games,
                  })}
                </Text>
              ) : null}
              {mt.mvps > 0 && <Text style={styles.line}>{t('🏅 {n} lần MVP trận', { n: mt.mvps })}</Text>}
            </>
          )}
        </View>

        <Text style={styles.watermark}>Valo Shop Tracker</Text>
      </View>

      <Pressable onPress={share} disabled={capturing} style={({ pressed }) => [styles.shareBtn, pressed && styles.pressed]}>
        {capturing ? <ActivityIndicator color={Colors.white} /> : <Text style={styles.shareText}>{t('📷 CHIA SẺ ẢNH')}</Text>}
      </Pressable>
      <Text style={styles.note}>
        {t('Số liệu từ dữ liệu đã lưu trên máy: lịch sử shop mọi tài khoản, trận đấu của tài khoản đang dùng.')}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  center: { flex: 1, justifyContent: 'center', padding: Spacing.lg },
  chips: { gap: Spacing.sm },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontWeight: '700', fontSize: 13 },
  chipTextActive: { color: Colors.accent },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.accent + '66',
    borderRadius: Radius.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  kicker: { color: Colors.accent, fontSize: 12, fontWeight: '900', letterSpacing: 3 },
  title: { ...Type.display, fontSize: 28, marginTop: -Spacing.sm },
  tiles: { flexDirection: 'row', gap: Spacing.sm },
  tile: {
    flex: 1,
    backgroundColor: Colors.surfaceAlt,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.sm,
    alignItems: 'center',
  },
  tileValue: { ...Type.number, fontSize: 24 },
  tileCaption: { ...Type.caption, fontSize: 11, textAlign: 'center' },
  block: { gap: Spacing.sm },
  blockLabel: { ...Type.label, fontSize: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  flex: { flex: 1 },
  skinImage: { width: 110, height: 48 },
  agentIcon: { width: 28, height: 28, borderRadius: 14 },
  strong: { ...Type.subtitle, fontSize: 15 },
  muted: { ...Type.caption },
  line: { ...Type.body, fontSize: 13, flexShrink: 1 },
  watermark: { color: Colors.textDim, fontSize: 11, fontWeight: '800', letterSpacing: 2, textAlign: 'right' },
  shareBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.sm,
    paddingVertical: Spacing.md,
    alignItems: 'center',
  },
  shareText: { color: Colors.white, fontWeight: '900', letterSpacing: 1 },
  pressed: { opacity: 0.8 },
  note: { ...Type.caption, fontSize: 11, textAlign: 'center' },
});
