import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewNavigation } from 'react-native-webview';

import { completeLogin, isRedirectUrl } from '@/api/riotAuth';
import { describeRiotError } from '@/api/riotClient';
import { IOS_SAFARI_USER_AGENT, RIOT_AUTH, SHARDS, type Shard } from '@/constants/riotHeaders';
import { Colors, Radius, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAuthStore } from '@/store/useAuthStore';

type Phase = 'webview' | 'verifying' | 'error';

export default function LoginScreen() {
  const t = useT();
  const queryClient = useQueryClient();
  const shard = useAuthStore((s) => s.shard);
  const shardOverridden = useAuthStore((s) => s.shardOverridden);
  const setShard = useAuthStore((s) => s.setShard);

  const [phase, setPhase] = useState<Phase>('webview');
  const [error, setError] = useState<string | null>(null);
  const [webViewKey, setWebViewKey] = useState(0);
  const handled = useRef(false);

  const handleRedirect = useCallback(
    async (url: string) => {
      if (handled.current) return;
      handled.current = true;
      setPhase('verifying');
      try {
        await completeLogin(url);
        await queryClient.invalidateQueries({ queryKey: ['riot'] });
        if (router.canGoBack()) router.back();
        else router.replace('/');
      } catch (err) {
        setError(describeRiotError(err));
        setPhase('error');
      }
    },
    [queryClient],
  );

  /** Chặn việc tải trang playvalorant.com — chỉ cần token trong URL. */
  const onShouldStart = useCallback(
    (request: { url: string }) => {
      if (isRedirectUrl(request.url)) {
        handleRedirect(request.url);
        return false;
      }
      return true;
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
    setWebViewKey((k) => k + 1);
  };

  return (
    <View style={styles.screen}>
      <View style={styles.regionBar}>
        <Text style={styles.regionLabel}>{t('KHU VỰC')}</Text>
        <Pressable
          onPress={() => setShard(shard, false)}
          style={[styles.chip, !shardOverridden && styles.chipActive]}>
          <Text style={[styles.chipText, !shardOverridden && styles.chipTextActive]}>{t('Tự động')}</Text>
        </Pressable>
        {SHARDS.map((s: Shard) => {
          const active = shardOverridden && shard === s;
          return (
            <Pressable key={s} onPress={() => setShard(s, true)} style={[styles.chip, active && styles.chipActive]}>
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{s.toUpperCase()}</Text>
            </Pressable>
          );
        })}
      </View>

      {phase === 'webview' && (
        <WebView
          key={webViewKey}
          source={{ uri: RIOT_AUTH.AUTHORIZE_URL }}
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
