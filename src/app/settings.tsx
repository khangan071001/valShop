import { useQueryClient } from '@tanstack/react-query';
import { reloadAppAsync } from 'expo';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ReactNode } from 'react';
import * as Notifications from 'expo-notifications';
import { ActivityIndicator, Alert, AppState, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';

import { logout, logoutAll } from '@/api/riotAuth';
import { describeRiotError } from '@/api/riotClient';
import { SHARD_LABEL, SHARDS, type Shard } from '@/constants/riotHeaders';
import { AccentId, ACCENTS, Colors, getAccentId, getAmoled, Radius, setAccentId, setAmoled, Spacing } from '@/constants/theme';
import { enableAppLock, useAppLockStore } from '@/components/AppLock';
import { ProBadge } from '@/components/ProUpsell';
import { LANG_LABEL, translate, useLanguageStore, useLocale, useT, type Lang } from '@/i18n';
import { ASSET_QUERY_KEY, syncAssets, useAssetIndex } from '@/services/assetMapper';
import { clearHistory, shopResetLocalTime } from '@/services/shopHistory';
import {
  ensureNotificationPermission,
  isBackgroundTaskAvailable,
  runWishlistCheck,
  syncBackgroundTask,
} from '@/services/wishlistAlert';
import { clearShopWidget } from '@/services/widgetSync';
import { ALT_ICONS, getAppIcon, setAppIcon, supportsAppIcons } from '@/services/appIcon';
import { exportBackup, importBackup } from '@/services/backup';
import { isCrashReportingEnabled, setCrashReportingEnabled } from '@/services/crashReporting';
import { useProStore } from '@/services/pro';
import { formatRiotId, useAuthStore, type RiotAccount } from '@/store/useAuthStore';
import { anyShopAlertEnabled, useWishlistStore } from '@/store/useWishlistStore';
import { useShopRulesStore } from '@/store/useShopRulesStore';

const SUPPORT_URL = 'https://khangan071001.github.io/valor-tracker-site/';
const PRIVACY_POLICY_URL = 'https://khangan071001.github.io/valor-tracker-site/privacy.html';

const openExternal = (url: string) => {
  WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url).catch(() => undefined));
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({
  label,
  detail,
  onPress,
  right,
  destructive,
  busy,
}: {
  label: string;
  detail?: string;
  onPress?: () => void;
  right?: ReactNode;
  destructive?: boolean;
  busy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress || busy}
      style={({ pressed }) => [styles.row, pressed && onPress ? styles.pressed : null]}>
      <View style={styles.rowText}>
        <Text style={[styles.rowLabel, destructive && { color: Colors.accent }]}>{label}</Text>
        {detail ? <Text style={styles.rowDetail}>{detail}</Text> : null}
      </View>
      {busy ? <ActivityIndicator color={Colors.accent} /> : right}
    </Pressable>
  );
}

const LANGS: Lang[] = ['vi', 'en'];

export default function SettingsScreen() {
  const t = useT();
  const locale = useLocale();
  const lang = useLanguageStore((s) => s.lang);
  const queryClient = useQueryClient();
  const { data: index } = useAssetIndex();
  const { puuid, shard, setShard, accounts: accountMap, activePuuid } = useAuthStore();
  const accounts = Object.values(accountMap).sort((a, b) => a.addedAt - b.addedAt);
  const notificationsEnabled = useWishlistStore((s) => s.notificationsEnabled);
  const setNotificationsEnabled = useWishlistStore((s) => s.setNotificationsEnabled);
  const nightMarketAlert = useWishlistStore((s) => s.nightMarketAlert);
  const setNightMarketAlert = useWishlistStore((s) => s.setNightMarketAlert);
  const bundleAlert = useWishlistStore((s) => s.bundleAlert);
  const setBundleAlert = useWishlistStore((s) => s.setBundleAlert);
  const smartReminders = useWishlistStore((s) => s.smartReminders);
  const setSmartReminders = useWishlistStore((s) => s.setSmartReminders);
  const isPro = useProStore((s) => s.isPro);
  const isPaidPro = useProStore((s) => s.isPaidPro);
  const isTrial = useProStore((s) => s.isTrial);
  const trialDaysLeft = useProStore((s) => s.trialDaysLeft);
  /** Toggle for a Pro feature: without Pro → open the upgrade screen instead of enabling. */
  const proToggle = (apply: (enabled: boolean) => void) => (value: boolean) => {
    if (!isPro) router.push('/pro');
    else toggleAlert(value, apply);
  };
  const wishlistCount = useWishlistStore((s) => s.skinLevelUuids.length);
  const rulesCount = useShopRulesStore((s) => s.rules.length);
  const appLock = useAppLockStore((s) => s.enabled);
  /** The color in effect (at app launch) and the selected color (applied after reload). */
  const [appliedAccent] = useState<AccentId>(getAccentId);
  const [accent, setAccent] = useState<AccentId>(appliedAccent);

  const [crashReports, setCrashReports] = useState(isCrashReportingEnabled);

  const toggleAppLock = async (value: boolean) => {
    // Turning the lock off is always allowed (even without Pro); turning it on requires Pro.
    if (!value) return useAppLockStore.getState().setEnabled(false);
    if (!isPro) return router.push('/pro');
    const error = await enableAppLock();
    if (error) Alert.alert(t('Không bật được khóa app'), error);
  };

  const [appIcon, setAppIconState] = useState<string | null>(getAppIcon);
  const changeAppIcon = async (id: string | null) => {
    // Even without Pro, resetting to the default icon is allowed.
    if (!isPro && id !== null) return router.push('/pro');
    if (id === appIcon) return;
    try {
      await setAppIcon(id);
      setAppIconState(id);
    } catch {
      Alert.alert(t('Không đổi được icon'), t('Vui lòng thử lại sau.'));
    }
  };

  const [appliedAmoled] = useState(getAmoled);
  const [amoled, setAmoledState] = useState(appliedAmoled);
  const toggleAmoled = (value: boolean) => {
    if (!isPro && value) return router.push('/pro');
    setAmoled(value);
    setAmoledState(value);
  };

  const changeAccent = (id: AccentId) => {
    if (!isPro && id !== 'red') return router.push('/pro');
    if (id === accent) return;
    setAccentId(id);
    setAccent(id);
    Alert.alert(t('Đổi màu giao diện'), t('App sẽ tải lại để áp dụng màu mới.'), [
      { text: t('Để sau'), style: 'cancel' },
      { text: t('Tải lại ngay'), onPress: () => void reloadAppAsync('accent-color') },
    ]);
  };

  const [bgAvailable, setBgAvailable] = useState<boolean | null>(null);
  const [busy, setBusy] = useState<'assets' | 'check' | 'lang' | 'backup' | 'restore' | null>(null);

  useEffect(() => {
    isBackgroundTaskAvailable()
      .then(setBgAvailable)
      .catch(() => setBgAvailable(false));
  }, []);

  // The OS notification permission is off (denied initially / disabled in system Settings) while the in-app toggle is on
  // → say so clearly, so the user doesn't think they're getting notifications. Re-check when returning from system Settings.
  const alertsOn = useWishlistStore(anyShopAlertEnabled);
  const [notifDenied, setNotifDenied] = useState(false);
  useEffect(() => {
    const check = () => {
      Notifications.getPermissionsAsync()
        // Only when the user has DENIED it (never having been asked doesn't count as "blocked").
        .then((p) => setNotifDenied(p.status === 'denied'))
        .catch(() => undefined);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);

  const changeLanguage = async (next: Lang) => {
    if (next === lang || busy) return;
    useLanguageStore.getState().setLang(next);
    setBusy('lang');
    try {
      const data = await syncAssets(true);
      queryClient.setQueryData(ASSET_QUERY_KEY, data);
    } catch {
      Alert.alert(
        translate('Lỗi'),
        translate('Không tải được dữ liệu game theo ngôn ngữ mới. Dữ liệu cũ vẫn được giữ nguyên.'),
      );
    } finally {
      setBusy(null);
    }
  };

  const changeShard = (s: Shard) => {
    if (s === shard) return;
    setShard(s, true);
    queryClient.removeQueries({ queryKey: ['riot'] });
  };

  /** Enable a notification type: request permission first; after toggling, re-sync the background task. */
  const toggleAlert = async (value: boolean, apply: (enabled: boolean) => void) => {
    if (value) {
      const granted = await ensureNotificationPermission();
      if (!granted) {
        Alert.alert(
          t('Chưa có quyền thông báo'),
          Platform.OS === 'ios'
            ? t('Hãy bật thông báo cho ứng dụng trong Cài đặt iOS.')
            : t('Hãy bật thông báo cho ứng dụng trong Cài đặt của máy.'),
          [
          { text: t('Để sau'), style: 'cancel' },
            { text: t('Mở Cài đặt'), onPress: () => Linking.openSettings() },
          ],
        );
        return;
      }
    }
    apply(value);
    await syncBackgroundTask().catch(() => undefined);
  };

  /** Backup / restore (Pro): without Pro → open the upgrade screen. */
  const runBackup = async () => {
    if (!isPro) return router.push('/pro');
    setBusy('backup');
    try {
      await exportBackup();
    } catch (err) {
      Alert.alert(t('Không sao lưu được'), err instanceof Error ? err.message : t('Vui lòng thử lại sau.'));
    } finally {
      setBusy(null);
    }
  };

  const runRestore = () => {
    if (!isPro) return router.push('/pro');
    Alert.alert(
      t('Khôi phục dữ liệu'),
      t('Yêu thích, lịch sử shop và cài đặt sẽ được thay bằng dữ liệu trong file. Tiếp tục?'),
      [
        { text: t('Hủy'), style: 'cancel' },
        {
          text: t('Chọn file'),
          onPress: async () => {
            setBusy('restore');
            try {
              const langBefore = useLanguageStore.getState().lang;
              const n = await importBackup();
              if (n !== null) {
                // The file has a different language → re-download skin / weapon / agent names in the new language (like when changing language).
                if (useLanguageStore.getState().lang !== langBefore) {
                  await syncAssets(true)
                    .then((data) => queryClient.setQueryData(ASSET_QUERY_KEY, data))
                    .catch(() => undefined);
                }
                // Notifications are enabled in the file → request permission + register the background task now (don't wait for the next launch).
                if (anyShopAlertEnabled(useWishlistStore.getState())) await ensureNotificationPermission().catch(() => false);
                await syncBackgroundTask().catch(() => undefined);
                Alert.alert(t('Đã khôi phục'), t('Đã khôi phục {n} mục dữ liệu.', { n }));
              }
            } catch (err) {
              Alert.alert(t('Không khôi phục được'), err instanceof Error ? err.message : t('Vui lòng thử lại sau.'));
            } finally {
              setBusy(null);
            }
          },
        },
      ],
    );
  };

  const checkNow = async () => {
    setBusy('check');
    try {
      const granted = await ensureNotificationPermission();
      const result = await runWishlistCheck(true);
      queryClient.invalidateQueries({ queryKey: ['riot', 'storefront'] });
      if (result === 'no-match') Alert.alert(t('Đã kiểm tra'), t('Không có gì mới: Wishlist không trùng, không có Chợ Đêm hay Bundle mới.'));
      else if (result === 'notified' && !granted)
        Alert.alert(t('Có tin mới!'), t('Shop có tin mới cho bạn, nhưng thông báo đang bị tắt.'));
    } catch (err) {
      Alert.alert(t('Lỗi'), describeRiotError(err));
    } finally {
      setBusy(null);
    }
  };

  const refreshAssets = async () => {
    setBusy('assets');
    try {
      const next = await syncAssets(true);
      queryClient.setQueryData(ASSET_QUERY_KEY, next);
      Alert.alert(t('Đã cập nhật'), t('Dữ liệu phiên bản {version}.', { version: next.meta.gameVersion }));
    } catch {
      Alert.alert(t('Lỗi'), t('Không tải được dữ liệu từ valorant-api.com. Dữ liệu cũ vẫn được giữ nguyên.'));
    } finally {
      setBusy(null);
    }
  };

  const confirmClearHistory = () =>
    Alert.alert(t('Xóa lịch sử shop'), t('Toàn bộ lịch sử shop của tài khoản này sẽ bị xóa vĩnh viễn và không thể khôi phục.'), [
      { text: t('Hủy'), style: 'cancel' },
      { text: t('Xóa'), style: 'destructive', onPress: () => puuid && clearHistory(puuid) },
    ]);

  const afterLogout = async () => {
    queryClient.removeQueries({ queryKey: ['riot'] });
    await syncBackgroundTask().catch(() => undefined);
    if (!useAuthStore.getState().isAuthenticated) {
      clearShopWidget();
      router.dismissTo('/');
    }
  };

  const confirmLogout = (account: RiotAccount) =>
    Alert.alert(t('Đăng xuất'), t('Xóa token của {account} khỏi Keychain của thiết bị này?', { account: formatRiotId(account) }), [
      { text: t('Hủy'), style: 'cancel' },
      {
        text: t('Đăng xuất'),
        style: 'destructive',
        onPress: async () => {
          await logout(account.puuid);
          await afterLogout();
        },
      },
    ]);

  const confirmLogoutAll = () =>
    Alert.alert(
      t('Đăng xuất tất cả'),
      t('Xóa token của mọi tài khoản khỏi Keychain và xóa cookie đăng nhập Riot trong WebView?'),
      [
        { text: t('Hủy'), style: 'cancel' },
        {
          text: t('Đăng xuất tất cả'),
          style: 'destructive',
          onPress: async () => {
            await logoutAll();
            await afterLogout();
          },
        },
      ],
    );

  const syncedAt = index ? new Date(index.meta.syncedAt).toLocaleString(locale) : '—';

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Section title="VALOR TRACKER PRO">
        <Row
          label={
            isPaidPro
              ? t('✓ Đã mở khóa Pro')
              : isTrial
                ? t('🎁 Dùng thử Pro · còn {n} ngày', { n: trialDaysLeft })
                : t('Nâng cấp Pro')
          }
          detail={
            isPaidPro
              ? t('Cảm ơn bạn đã ủng hộ!')
              : isTrial
                ? t('Chạm để mua trọn đời trước khi hết hạn')
                : t('Không giới hạn tài khoản, thông báo Chợ Đêm/Bundle, lịch sử đầy đủ, phân tích trận')
          }
          onPress={() => router.push('/pro')}
        />
      </Section>

      <Section title={t('BẢO MẬT')}>
        <Row
          label={t('Khóa app bằng Face ID / vân tay')}
          detail={t('Yêu cầu xác thực khi mở app hoặc quay lại sau 30 giây')}
          right={
            <View style={styles.proRight}>
              {!isPro && <ProBadge />}
              <Switch
                value={appLock}
                onValueChange={toggleAppLock}
                trackColor={{ true: Colors.accent, false: Colors.border }}
              />
            </View>
          }
        />
        <Row
          label={t('Gửi báo cáo lỗi ẩn danh')}
          detail={t('Khi app gặp lỗi, gửi thông tin kỹ thuật để sửa nhanh hơn. Không gồm Riot ID, token hay dữ liệu shop.')}
          right={
            <Switch
              value={crashReports}
              onValueChange={(v) => {
                setCrashReportingEnabled(v);
                setCrashReports(v);
              }}
              trackColor={{ true: Colors.accent, false: Colors.border }}
            />
          }
        />
      </Section>

      <Section title={t('GIAO DIỆN')}>
        <View style={styles.accentHead}>
          <Text style={styles.rowLabel}>{t('Màu nhấn')}</Text>
          {!isPro && <ProBadge />}
        </View>
        <View style={styles.shardGrid}>
          {ACCENTS.map((a) => (
            <Pressable
              key={a.id}
              onPress={() => changeAccent(a.id)}
              style={[styles.accentItem, accent === a.id && { borderColor: a.color }]}>
              <View style={[styles.accentSwatch, { backgroundColor: a.color }]} />
              <Text style={styles.rowDetail}>{t(a.name)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.divider} />
        <Row
          label={t('Nền đen tuyền (AMOLED)')}
          detail={t('Đen hoàn toàn, tiết kiệm pin trên màn hình OLED')}
          right={
            <View style={styles.proRight}>
              {!isPro && <ProBadge />}
              <Switch value={amoled} onValueChange={toggleAmoled} trackColor={{ true: Colors.accent, false: Colors.border }} />
            </View>
          }
        />
        {(accent !== appliedAccent || amoled !== appliedAmoled) && (
          <Pressable onPress={() => void reloadAppAsync('accent-color')}>
            <Text style={styles.note}>{t('Màu mới sẽ áp dụng sau khi tải lại app — chạm để tải lại.')}</Text>
          </Pressable>
        )}
        {supportsAppIcons() && (
          <>
            <View style={styles.divider} />
            <View style={styles.accentHead}>
              <Text style={styles.rowLabel}>{t('Icon app')}</Text>
              {!isPro && <ProBadge />}
            </View>
            <View style={styles.shardGrid}>
              {ALT_ICONS.map((icon) => (
                <Pressable
                  key={icon.id ?? 'default'}
                  onPress={() => changeAppIcon(icon.id)}
                  style={[styles.iconItem, appIcon === icon.id && styles.iconItemActive]}>
                  <Image source={icon.thumb} style={styles.iconThumb} />
                  <Text style={styles.rowDetail}>{t(icon.name)}</Text>
                </Pressable>
              ))}
            </View>
          </>
        )}
      </Section>

      <Section title={t('NGÔN NGỮ')}>
        <View style={styles.shardGrid}>
          {LANGS.map((l) => (
            <Pressable
              key={l}
              onPress={() => changeLanguage(l)}
              disabled={busy === 'lang'}
              style={[styles.shard, lang === l && styles.shardActive]}>
              <Text style={[styles.shardCode, lang === l && styles.shardCodeActive]}>{LANG_LABEL[l]}</Text>
              <Text style={styles.rowDetail}>{l.toUpperCase()}</Text>
            </Pressable>
          ))}
        </View>
        {busy === 'lang' && (
          <View style={styles.langBusy}>
            <ActivityIndicator color={Colors.accent} />
            <Text style={styles.rowDetail}>{t('Đang tải dữ liệu game theo ngôn ngữ mới…')}</Text>
          </View>
        )}
      </Section>

      <Section title={t('KHU VỰC (TÀI KHOẢN ĐANG DÙNG)')}>
        <View style={styles.shardGrid}>
          {SHARDS.map((s) => (
            <Pressable
              key={s}
              onPress={() => changeShard(s)}
              style={[styles.shard, shard === s && styles.shardActive]}>
              <Text style={[styles.shardCode, shard === s && styles.shardCodeActive]}>{s.toUpperCase()}</Text>
              <Text style={styles.rowDetail}>{t(SHARD_LABEL[s])}</Text>
            </Pressable>
          ))}
        </View>
      </Section>

      <Section title={t('THÔNG BÁO')}>
        {notifDenied && alertsOn && (
          <Row
            label={t('⚠️ Quyền thông báo đang tắt')}
            detail={t('Máy đang chặn thông báo của app nên bạn sẽ không nhận được báo shop. Chạm để mở Cài đặt.')}
            onPress={() => Linking.openSettings()}
          />
        )}
        <Row
          label={t('Báo khi shop có skin yêu thích')}
          detail={t('Kiểm tra sau {time} · {count} skin trong Wishlist', { time: shopResetLocalTime(5), count: wishlistCount })}
          right={
            <Switch
              value={notificationsEnabled}
              onValueChange={(v) => toggleAlert(v, setNotificationsEnabled)}
              trackColor={{ true: Colors.accent, false: Colors.border }}
            />
          }
        />
        <View style={styles.divider} />
        <Row
          label={t('Báo khi Chợ Đêm mở')}
          detail={isPro ? t('Mỗi đợt Chợ Đêm báo một lần') : t('PRO · Mỗi đợt Chợ Đêm báo một lần')}
          right={
            <Switch
              value={isPro && nightMarketAlert}
              onValueChange={proToggle(setNightMarketAlert)}
              trackColor={{ true: Colors.accent, false: Colors.border }}
            />
          }
        />
        <View style={styles.divider} />
        <Row
          label={t('Báo khi có Bundle mới')}
          detail={isPro ? t('Khi gói nổi bật mới lên shop') : t('PRO · Khi gói nổi bật mới lên shop')}
          right={
            <Switch
              value={isPro && bundleAlert}
              onValueChange={proToggle(setBundleAlert)}
              trackColor={{ true: Colors.accent, false: Colors.border }}
            />
          }
        />
        <View style={styles.divider} />
        <Row
          label={t('Nhắc nhở thông minh')}
          detail={
            (isPro ? '' : 'PRO · ') +
            t('Bundle/Chợ Đêm sắp hết, nhiệm vụ tuần chưa xong, Act sắp kết thúc')
          }
          right={
            <Switch
              value={isPro && smartReminders}
              onValueChange={proToggle(setSmartReminders)}
              trackColor={{ true: Colors.accent, false: Colors.border }}
            />
          }
        />
        <View style={styles.divider} />
        <Row
          label={t('Luật báo shop tùy chỉnh')}
          detail={t('Ví dụ: mọi skin dao, Vandal từ Exclusive · {n} luật', { n: rulesCount })}
          onPress={() => router.push('/shop-rules')}
          right={
            <View style={styles.proRight}>
              {!isPro && <ProBadge />}
              <Text style={styles.rowDetail}>›</Text>
            </View>
          }
        />
        <View style={styles.divider} />
        <Row
          label={t('Kiểm tra ngay')}
          detail={t('Tải shop và kiểm tra Wishlist, Chợ Đêm, Bundle mới')}
          onPress={checkNow}
          busy={busy === 'check'}
        />
        {bgAvailable === false && (
          <Text style={styles.warning}>
            {Platform.OS === 'ios'
              ? t(
                  'Làm mới ứng dụng trong nền đang bị tắt (Cài đặt › Cài đặt chung › Làm mới ứng dụng trong nền). App vẫn kiểm tra mỗi khi bạn mở.',
                )
              : t('Tác vụ nền đang bị hạn chế (Cài đặt › Ứng dụng › Valor Tracker › Pin). App vẫn kiểm tra mỗi khi bạn mở.')}
          </Text>
        )}
        <Text style={styles.note}>
          {Platform.OS === 'ios'
            ? t(
                'iOS tự quyết định thời điểm chạy tác vụ nền nên thông báo có thể đến muộn hơn {time}. App cũng tự kiểm tra mỗi lần bạn mở.',
                { time: shopResetLocalTime(5) },
              )
            : t('Android có thể hoãn tác vụ nền khi tiết kiệm pin nên thông báo có thể đến muộn hơn {time}. App cũng tự kiểm tra mỗi lần bạn mở.', {
                time: shopResetLocalTime(5),
              })}
        </Text>
      </Section>

      <Section title={t('DỮ LIỆU')}>
        <Row
          label={t('Làm mới dữ liệu skin')}
          detail={t('Phiên bản {version} · cập nhật {date}', { version: index?.meta.gameVersion ?? '—', date: syncedAt })}
          onPress={refreshAssets}
          busy={busy === 'assets'}
        />
        <View style={styles.divider} />
        <Row
          label={t('Sao lưu dữ liệu')}
          detail={(isPro ? '' : 'PRO · ') + t('Xuất Yêu thích, lịch sử shop, cài đặt ra file (không gồm mật khẩu/token)')}
          onPress={runBackup}
          busy={busy === 'backup'}
        />
        <View style={styles.divider} />
        <Row
          label={t('Khôi phục từ file')}
          detail={(isPro ? '' : 'PRO · ') + t('Dùng khi đổi máy: đăng nhập lại tài khoản rồi chọn file sao lưu')}
          onPress={runRestore}
          busy={busy === 'restore'}
        />
        <View style={styles.divider} />
        <Row label={t('Xóa lịch sử shop')} onPress={confirmClearHistory} destructive />
      </Section>

      <Section title={t('TÀI KHOẢN')}>
        {accounts.map((a, i) => (
          <View key={a.puuid} style={styles.gap}>
            {i > 0 && <View style={styles.divider} />}
            <Row
              label={formatRiotId(a)}
              detail={`${t(SHARD_LABEL[a.shard])}${a.puuid === activePuuid ? t(' · đang dùng') : ''}`}
              onPress={() => confirmLogout(a)}
              right={<Text style={styles.logoutText}>{t('Đăng xuất')}</Text>}
            />
          </View>
        ))}
        <View style={styles.divider} />
        <Row label={t('＋ Thêm tài khoản')} onPress={() => router.push('/login')} />
        {accounts.length > 1 && (
          <>
            <View style={styles.divider} />
            <Row label={t('Đăng xuất tất cả')} onPress={confirmLogoutAll} destructive />
          </>
        )}
      </Section>

      <Section title={t('PHÁP LÝ & HỖ TRỢ')}>
        <Row
          label={t('Chính sách bảo mật')}
          detail={t('Cách ứng dụng bảo vệ dữ liệu và quyền riêng tư của bạn')}
          onPress={() => openExternal(PRIVACY_POLICY_URL)}
        />
        <View style={styles.divider} />
        <Row
          label={t('Hỗ trợ & FAQ')}
          detail={t('Câu hỏi thường gặp và liên hệ hỗ trợ')}
          onPress={() => openExternal(SUPPORT_URL)}
        />
      </Section>

      {/* Legal notice required by Riot for third-party products. */}
      <View style={styles.footer}>
        <Text style={styles.footerTitle}>
          Valor Tracker {Constants.expoConfig?.version ? `v${Constants.expoConfig.version}` : ''}
        </Text>
        <Text style={styles.note}>
          {t(
            'Valor Tracker không được Riot Games xác nhận và không phản ánh quan điểm của Riot Games hay bất kỳ ai tham gia sản xuất, quản lý các sản phẩm của Riot Games. Riot Games và mọi tài sản liên quan là thương hiệu hoặc thương hiệu đã đăng ký của Riot Games, Inc.',
          )}
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  content: { padding: Spacing.lg, gap: Spacing.xl, paddingBottom: Spacing.xxl * 2 },
  section: { gap: Spacing.sm },
  sectionTitle: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 2 },
  card: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.xs },
  pressed: { opacity: 0.6 },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { color: Colors.text, fontSize: 15, fontWeight: '700' },
  rowDetail: { color: Colors.textMuted, fontSize: 12 },
  divider: { height: 1, backgroundColor: Colors.border },
  gap: { gap: Spacing.sm },
  logoutText: { color: Colors.accent, fontWeight: '700' },
  warning: { color: '#F5955B', fontSize: 12, lineHeight: 18 },
  note: { color: Colors.textDim, fontSize: 12, lineHeight: 18 },
  shardGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  shard: {
    width: '48.5%',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    padding: Spacing.sm,
    gap: 2,
  },
  shardActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  shardCode: { color: Colors.text, fontWeight: '900', fontSize: 16 },
  shardCodeActive: { color: Colors.accent },
  footer: { gap: Spacing.xs, alignItems: 'center' },
  footerTitle: { color: Colors.textMuted, fontSize: 12, fontWeight: '800', letterSpacing: 1 },
  proRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  accentHead: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  accentItem: {
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: Radius.md,
    padding: Spacing.sm,
    minWidth: 64,
  },
  accentSwatch: { width: 28, height: 28, borderRadius: 14 },
  iconItem: {
    alignItems: 'center',
    gap: 4,
    borderWidth: 2,
    borderColor: 'transparent',
    borderRadius: Radius.md,
    padding: Spacing.xs,
    width: 84,
  },
  iconItemActive: { borderColor: Colors.accent },
  iconThumb: { width: 56, height: 56, borderRadius: 13 },
  langBusy: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
});
