import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';
import type { ShouldStartLoadRequest } from 'react-native-webview/lib/WebViewTypes';

import { completeLogin, createNonce, isRedirectUrl } from '@/api/riotAuth';
import { ensureNotificationPermission } from '@/services/wishlistAlert';
import { anyShopAlertEnabled, useWishlistStore } from '@/store/useWishlistStore';
import { ProUpsell } from '@/components/ProUpsell';
import { FREE_ACCOUNT_LIMIT, useProStore } from '@/services/pro';
import { getAccounts } from '@/store/useAuthStore';
import { describeRiotError } from '@/api/riotClient';
import { authorizeUrl, IOS_SAFARI_USER_AGENT, SHARDS, type Shard } from '@/constants/riotHeaders';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { AppLockCover } from '@/components/AppLock';

/** Domain được phép hiển thị ở trang chính của WebView đăng nhập. */
const TRUSTED_LOGIN_HOSTS = [/(^|\.)riotgames\.com$/i, /(^|\.)playvalorant\.com$/i, /(^|\.)riotcdn\.net$/i];

function isTrustedLoginUrl(url: string): boolean {
  if (url === 'about:blank') return true;
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === 'https:' && TRUSTED_LOGIN_HOSTS.some((r) => r.test(hostname));
  } catch {
    return false;
  }
}

type Phase = 'webview' | 'verifying' | 'error';

function LoginScreen() {
  const t = useT();
  const queryClient = useQueryClient();
  // Chặn chụp/quay màn hình khi đang nhập mật khẩu Riot (Android: FLAG_SECURE; iOS: che khi quay màn hình).
  usePreventScreenCapture('riot-login');
  // Khu vực chỉ áp dụng cho tài khoản SẮP đăng nhập (null = tự phát hiện) — không đụng tài khoản hiện tại.
  const [pendingShard, setPendingShard] = useState<Shard | null>(null);

  const [phase, setPhase] = useState<Phase>('webview');
  const [error, setError] = useState<string | null>(null);
  const [webViewKey, setWebViewKey] = useState(0);
  const handled = useRef(false);
  // Nonce mới cho mỗi lần mở trang đăng nhập (kể cả khi bấm Thử lại).
  const [nonce, setNonce] = useState(createNonce);

  const handleRedirect = useCallback(
    async (url: string) => {
      if (handled.current) return;
      handled.current = true;
      setPhase('verifying');
      try {
        await completeLogin(url, nonce, pendingShard);
        // Thông báo Wishlist bật sẵn → xin quyền ngay sau lần đăng nhập đầu (không chặn điều hướng).
        if (anyShopAlertEnabled(useWishlistStore.getState())) {
          ensureNotificationPermission().catch(() => undefined);
        }
        await queryClient.invalidateQueries({ queryKey: ['riot'] });
        if (router.canGoBack()) router.back();
        else router.replace('/');
      } catch (err) {
        setError(describeRiotError(err));
        setPhase('error');
      }
    },
    [queryClient, pendingShard, nonce],
  );

  /**
   * - Chặn trang playvalorant.com (chỉ cần token trong URL).
   * - Bảo mật: trang chính (top frame) chỉ được thuộc domain của Riot; domain khác (link điều khoản,
   *   đăng nhập Google/Apple...) mở bằng trình duyệt hệ thống, tránh phishing bên trong khung "Đăng nhập Riot".
   *   iframe (captcha, 2FA) vẫn được tải bình thường.
   */
  const onShouldStart = useCallback(
    (request: ShouldStartLoadRequest) => {
      if (isRedirectUrl(request.url)) {
        handleRedirect(request.url);
        return false;
      }
      if (request.isTopFrame === false || isTrustedLoginUrl(request.url)) return true;
      if (/^https?:/i.test(request.url)) Linking.openURL(request.url).catch(() => undefined);
      return false;
    },
    [handleRedirect],
  );

  /** Dự phòng: một số luồng (VNG/2FA) chỉ báo URL qua onNavigationStateChange. */
  const onNavigationStateChange = useCallback(
    (nav: WebViewNavigation) => {
      if (isRedirectUrl(nav.url)) handleRedirect(nav.url);
    },
    [handleRedirect],
  );

  const retry = () => {
    handled.current = false;
    setError(null);
    setPhase('webview');
    setNonce(createNonce());
    setWebViewKey((k) => k + 1);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.regionBar}>
        <Text style={styles.regionLabel}>{t('KHU VỰC')}</Text>
        <Pressable
          onPress={() => setPendingShard(null)}
          style={[styles.chip, pendingShard === null && styles.chipActive]}>
          <Text style={[styles.chipText, pendingShard === null && styles.chipTextActive]}>{t('Tự động')}</Text>
        </Pressable>
        {SHARDS.map((s: Shard) => {
          const active = pendingShard === s;
          return (
            <Pressable key={s} onPress={() => setPendingShard(s)} style={[styles.chip, active && styles.chipActive]}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.toUpperCase()}</Text>
            </Pressable>
          );
        })}
      </View>

      {phase === 'webview' && (
        <WebView
          key={webViewKey}
          source={{ uri: authorizeUrl(nonce) }}
          userAgent={IOS_SAFARI_USER_AGENT}
          incognito={false}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          javaScriptEnabled
          domStorageEnabled
          startInLoadingState
          onShouldStartLoadWithRequest={onShouldStart}
          onNavigationStateChange={onNavigationStateChange}
          renderLoading={() => (
            <View style={[StyleSheet.absoluteFill, styles.center]}>
              <ActivityIndicator color={Colors.accent} size="large" />
            </View>
          )}
          style={styles.webview}
        />
      )}

      {phase === 'verifying' && (
        <View style={[styles.flex, styles.center]}>
          <ActivityIndicator color={Colors.accent} size="large" />
          <Text style={styles.status}>{t('Đang xác thực với Riot…')}</Text>
        </View>
      )}

      {phase === 'error' && (
        <View style={[styles.flex, styles.center]}>
          <Text style={styles.errorTitle}>{t('Đăng nhập thất bại')}</Text>
          <Text style={styles.status}>{error}</Text>
          <Pressable style={styles.button} onPress={retry}>
            <Text style={styles.buttonText}>{t('THỬ LẠI')}</Text>
          </Pressable>
        </View>
      )}

      <Text style={styles.footnote}>
        {t('Bạn đăng nhập trực tiếp trên trang chính thức của Riot. Ứng dụng không bao giờ thấy mật khẩu của bạn.')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: Spacing.md, padding: Spacing.xl },
  webview: { flex: 1, backgroundColor: Colors.background },
  regionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  regionLabel: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.5, marginRight: 2 },
  chip: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
  },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentMuted },
  chipText: { color: Colors.textMuted, fontSize: 12, fontWeight: '700' },
  chipTextActive: { color: Colors.accent },
  status: { color: Colors.textMuted, fontSize: 15, textAlign: 'center' },
  errorTitle: { color: Colors.accent, fontSize: 20, fontWeight: '900' },
  button: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.xl, paddingVertical: Spacing.md },
  buttonText: { color: Colors.white, fontWeight: '800', letterSpacing: 1 },
  footnote: {
    color: Colors.textDim,
    fontSize: 11,
    textAlign: 'center',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.sm,
  },
});

/** Bản miễn phí dùng tối đa FREE_ACCOUNT_LIMIT tài khoản; thêm tài khoản nữa cần Pro. */
export default function LoginRoute() {
  const t = useT();
  const isPro = useProStore((s) => s.isPro);
  // Đọc một lần khi mở màn: số tài khoản đã lưu trên máy (không tính tài khoản đang đăng nhập dở).
  const [count] = useState(() => getAccounts().length);
  return (
    <View style={styles.screen}>
      {!isPro && count >= FREE_ACCOUNT_LIMIT ? (
        <View style={[styles.screen, styles.center]}>
          <ProUpsell
            title={t('Thêm tài khoản thứ {n}', { n: count + 1 })}
            body={t('Bản miễn phí dùng tối đa {n} tài khoản Riot. Nâng cấp Pro để thêm không giới hạn.', { n: FREE_ACCOUNT_LIMIT })}
          />
        </View>
      ) : (
        <LoginScreen />
      )}
      {/* iOS: màn modal nằm đè lên lớp khóa ở root → che ngay trong màn này. */}
      <AppLockCover />
    </View>
  );
}
