import { useEffect } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { PRO_GOLD } from '@/components/ProUpsell';
import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import {
  buyPro,
  ensureStoreReady,
  FREE_ACCOUNT_LIMIT,
  FREE_HISTORY_DAYS,
  PRO_TRIAL_DAYS,
  restorePro,
  setDevPro,
  setDevTrialExpired,
  useProStore,
} from '@/services/pro';
import { AppLockCover } from '@/components/AppLock';

export default function ProScreen() {
  const t = useT();
  const { isPaidPro, isTrial, trialDaysLeft, status, price, busy, error } = useProStore();
  // Store connection at app launch failed / no price yet → retry when opening this screen.
  useEffect(() => {
    void ensureStoreReady();
  }, []);

  const rows: [string, string, string][] = [
    [t('Shop, ví, Chợ Đêm, Kho skin, E-sports'), '✓', '✓'],
    [t('Yêu thích + thông báo skin yêu thích'), '✓', '✓'],
    [t('Công cụ chuột & tâm ngắm'), '✓', '✓'],
    [t('Số tài khoản Riot'), String(FREE_ACCOUNT_LIMIT), t('Không giới hạn')],
    [t('Thông báo Chợ Đêm mở, Bundle mới'), '—', '✓'],
    [t('Luật báo shop tùy chỉnh'), '—', '✓'],
    [t('Phụ kiện yêu thích + thông báo'), '—', '✓'],
    [t('Lịch sử shop'), t('{n} ngày', { n: FREE_HISTORY_DAYS }), t('Toàn bộ + thống kê')],
    [t('Chi tiết trận & biểu đồ RR'), '—', '✓'],
    [t('Ước tính MMR (Elo)'), '—', '✓'],
    [t('Phân tích map, đặc vụ, súng, clutch & RR cả mùa'), '—', '✓'],
    [t('Máy tính Battle Pass'), '—', '✓'],
    [t('Thư viện tâm ngắm'), '—', '✓'],
    [t('Shop mọi tài khoản'), '—', '✓'],
    [t('Định giá kho skin'), '—', '✓'],
    [t('Poster khoe skin'), '—', '✓'],
    [t('Bộ sưu tập theo chủ đề'), '—', '✓'],
    [t('So sánh skin'), '—', '✓'],
    [t('Điểm shop hôm nay'), '—', '✓'],
    ...(Platform.OS === 'android'
      ? ([
          [t('Widget Rank'), '—', '✓'],
          [t('Widget Battle Pass'), '—', '✓'],
          [t('Widget MMR (Elo)'), '—', '✓'],
        ] as [string, string, string][])
      : []),
    [t('Thống kê skin yêu thích xuất hiện'), '—', '✓'],
    [t('Khóa app, màu, nền AMOLED & icon app'), '—', '✓'],
    [t('Nhắc nhở thông minh'), '—', '✓'],
    [t('Mục tiêu mua skin'), '—', '✓'],
    [t('Sao lưu & khôi phục dữ liệu'), '—', '✓'],
  ];

  const onRestore = async () => {
    const ok = await restorePro();
    if (ok) Alert.alert(t('Đã khôi phục'), t('Gói Pro đã được kích hoạt trên thiết bị này.'));
    else if (!useProStore.getState().error)
      Alert.alert(
        t('Không tìm thấy giao dịch'),
        Platform.OS === 'ios'
          ? t('Apple ID này chưa mua gói Pro.')
          : t('Tài khoản Google này chưa mua gói Pro.'),
      );
  };

  return (
    <View style={styles.flex}>
      <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>VALOR TRACKER</Text>
        <Text style={styles.pro}>PRO</Text>
        <Text style={[styles.heroSub, isTrial && styles.trialBadge]}>
          {isPaidPro
            ? t('Bạn đang dùng Pro. Cảm ơn bạn đã ủng hộ!')
            : isTrial
              ? t('🎁 Đang dùng thử Pro miễn phí · còn {n} ngày', { n: trialDaysLeft })
              : t('Mua một lần, dùng trọn đời. Không thuê bao.')}
        </Text>
        {isTrial && (
          <Text style={styles.heroSub}>
            {t('Hết {n} ngày tự quay về bản Miễn phí, không tự động trừ tiền.', { n: PRO_TRIAL_DAYS })}
          </Text>
        )}
      </View>

      <View style={styles.table}>
        <View style={[styles.row, styles.headRow]}>
          <Text style={[styles.cellLabel, styles.head]}>{t('Tính năng')}</Text>
          <Text style={[styles.cell, styles.head]}>{t('Miễn phí')}</Text>
          <Text style={[styles.cell, styles.head, styles.proCol]}>PRO</Text>
        </View>
        {rows.map(([label, free, pro]) => (
          <View key={label} style={styles.row}>
            <Text style={styles.cellLabel}>{label}</Text>
            <Text style={styles.cell}>{free}</Text>
            <Text style={[styles.cell, styles.proCol]}>{pro}</Text>
          </View>
        ))}
      </View>

      {isPaidPro ? (
        <View style={styles.owned}>
          <Text style={styles.ownedText}>{t('✓ Đã mở khóa Pro')}</Text>
        </View>
      ) : (
        <Pressable
          disabled={busy !== null || status !== 'ready' || !price}
          onPress={buyPro}
          style={({ pressed }) => [
            styles.buy,
            (busy !== null || status !== 'ready' || !price) && styles.disabled,
            pressed && styles.pressed,
          ]}>
          {busy === 'purchase' ? (
            <ActivityIndicator color={Colors.background} />
          ) : (
            <Text style={styles.buyText}>
              {status === 'unavailable'
                ? t('Cửa hàng chưa sẵn sàng')
                : price
                  ? t('MUA PRO · {price}', { price })
                  : status === 'ready'
                    ? t('Sản phẩm chưa có trên cửa hàng')
                    : t('Đang tải giá…')}
            </Text>
          )}
        </Pressable>
      )}

      {error ? <Text style={styles.error}>{error}</Text> : null}

      <Pressable onPress={onRestore} disabled={busy !== null} style={styles.restore}>
        {busy === 'restore' ? (
          <ActivityIndicator color={Colors.textMuted} />
        ) : (
          <Text style={styles.restoreText}>{t('Khôi phục giao dịch đã mua')}</Text>
        )}
      </Pressable>

      <Text style={styles.note}>
        {Platform.OS === 'ios'
          ? t(
              'Thanh toán qua Apple (App Store) bằng Apple ID của bạn; ứng dụng không nhận thông tin thẻ. Gói Pro gắn với Apple ID, dùng được trên các thiết bị cùng tài khoản bằng nút Khôi phục.',
            )
          : t(
              'Thanh toán qua Google Play bằng tài khoản Google của bạn; ứng dụng không nhận thông tin thẻ. Gói Pro gắn với tài khoản Google, dùng được trên các thiết bị cùng tài khoản bằng nút Khôi phục.',
            )}
      </Text>
      {status === 'unavailable' && (
        <Text style={styles.note}>
          {Platform.OS === 'ios'
            ? t('Không kết nối được cửa hàng (máy chưa đăng nhập App Store hoặc đang offline).')
            : t('Không kết nối được cửa hàng (máy chưa đăng nhập Google Play hoặc đang offline).')}
        </Text>
      )}

      {__DEV__ && (
        <View style={styles.devGroup}>
          <View style={styles.dev}>
            <Text style={styles.devText}>{t('Chỉ bản dev: bật Pro giả để thử giao diện')}</Text>
            <Switch value={isPaidPro} onValueChange={setDevPro} trackColor={{ true: PRO_GOLD, false: Colors.border }} />
          </View>
          {!isPaidPro && (
            <View style={styles.dev}>
              <Text style={styles.devText}>{t('Chỉ bản dev: giả lập hết 7 ngày dùng thử')}</Text>
              <Switch
                value={!isTrial}
                onValueChange={setDevTrialExpired}
                trackColor={{ true: PRO_GOLD, false: Colors.border }}
              />
            </View>
          )}
        </View>
      )}
      </ScrollView>
      {/* iOS: the modal screen sits above the lock layer at root → cover it right inside this screen. */}
      <AppLockCover />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { padding: Spacing.lg, gap: Spacing.lg, paddingBottom: Spacing.xxl * 2 },
  hero: {
    alignItems: 'center',
    gap: 2,
    paddingVertical: Spacing.xl,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: PRO_GOLD + '66',
    backgroundColor: Colors.surface,
  },
  heroTitle: { ...Type.label, color: Colors.text },
  pro: { fontSize: 48, fontWeight: '900', color: PRO_GOLD, letterSpacing: 6 },
  heroSub: { ...Type.caption, textAlign: 'center', paddingHorizontal: Spacing.lg },
  trialBadge: { color: PRO_GOLD, fontWeight: '800' },
  table: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm + 2,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    gap: Spacing.sm,
  },
  headRow: { borderTopWidth: 0, backgroundColor: Colors.surfaceAlt },
  head: { color: Colors.textMuted, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  cellLabel: { flex: 1, color: Colors.text, fontSize: 13 },
  cell: { width: 76, textAlign: 'center', color: Colors.textMuted, fontSize: 13, fontWeight: '700' },
  proCol: { color: PRO_GOLD },
  buy: { backgroundColor: PRO_GOLD, borderRadius: Radius.md, paddingVertical: Spacing.lg, alignItems: 'center' },
  buyText: { color: Colors.background, fontSize: 16, fontWeight: '900', letterSpacing: 1 },
  disabled: { opacity: 0.5 },
  pressed: { opacity: 0.85 },
  owned: { borderWidth: 1, borderColor: Colors.win, borderRadius: Radius.md, paddingVertical: Spacing.lg, alignItems: 'center' },
  ownedText: { color: Colors.win, fontSize: 16, fontWeight: '900' },
  error: { color: Colors.loss, textAlign: 'center' },
  restore: { alignItems: 'center', paddingVertical: Spacing.sm },
  restoreText: { color: Colors.text, fontWeight: '700', textDecorationLine: 'underline' },
  note: { ...Type.caption, fontSize: 12, lineHeight: 18, textAlign: 'center' },
  devGroup: { gap: Spacing.sm },
  dev: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.md,
  },
  devText: { ...Type.caption, flexShrink: 1 },
});
