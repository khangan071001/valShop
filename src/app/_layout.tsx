import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { DarkTheme, router, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Alert, AppState } from 'react-native';

import { AppLockOverlay } from '@/components/AppLock';
import { Colors } from '@/constants/theme';
import { onSessionExpired } from '@/api/riotAuth';
import { riotQueryKeys } from '@/api/riotEndpoints';
import { translate, useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useBattlePassWidgetSync } from '@/services/battlePassWidget';
import { cleanupBackupFiles } from '@/services/backup';
import { pruneMatchCache } from '@/services/matchCache';
import { writeQueryCache } from '@/services/queryCache';
import { onStorefrontFetched } from '@/services/shopHistory';
import { useMmrWidgetSync } from '@/services/mmrWidget';
import { useRankWidgetSync } from '@/services/rankWidget';
import { initProTrial, isAccountUsable, refreshTrialStatus, startPro } from '@/services/pro';
import { recordAppOpen } from '@/services/streak';
// Import at module scope: registers TaskManager.defineTask before iOS wakes the app in the background.
import { configureNotificationHandler, runWishlistCheck, syncBackgroundTask } from '@/services/wishlistAlert';
import { useAuthStore } from '@/store/useAuthStore';
import { anyShopAlertEnabled, useWishlistStore } from '@/store/useWishlistStore';

configureNotificationHandler();

const valorantTheme: Theme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    primary: Colors.accent,
    background: Colors.background,
    card: Colors.background,
    text: Colors.text,
    border: Colors.border,
    notification: Colors.accent,
  },
};

/** Sync the offline data store as soon as the app opens (MMKV cache shows instantly). */
function AssetBootstrap() {
  useAssetIndex();
  // Shop fetched by the notification check (opening / returning to the app) → put it straight into the Shop screen's cache.
  const queryClient = useQueryClient();
  useEffect(
    () =>
      onStorefrontFetched((puuid, store) => {
        const account = useAuthStore.getState().accounts[puuid];
        if (!account) return;
        queryClient.setQueryData(riotQueryKeys.storefront(puuid, account.shard), store);
        writeQueryCache('storefront', puuid, account.shard, store);
      }),
    [queryClient],
  );
  useBattlePassWidgetSync();
  useRankWidgetSync();
  useMmrWidgetSync();
  // Sync 7-day Pro trial with Keychain on startup, then connect to App Store / Google Play after 2.5 seconds.
  useEffect(() => {
    initProTrial().catch(() => undefined);
    const id = setTimeout(() => {
      startPro().catch(() => undefined);
    }, 2_500);
    // Clean up old match cache once the app is idle (at most once a day).
    const prune = setTimeout(() => {
      cleanupBackupFiles();
      pruneMatchCache().catch(() => undefined);
    }, 15_000);
    return () => {
      clearTimeout(id);
      clearTimeout(prune);
    };
  }, []);
  // Day streak & trial expiry check: record each time the user opens the app (background tasks don't go through here).
  useEffect(() => {
    recordAppOpen();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        recordAppOpen();
        refreshTrialStatus();
      }
    });
    return () => sub.remove();
  }, []);
  return null;
}

/**
 * Wishlist alert:
 * - Register / unregister the background task on sign-in or when settings change.
 * - Re-check every time the app returns to the foreground (fallback since iOS doesn't guarantee background run times).
 * - Tapping a notification → opens the right screen.
 */
function WishlistAlertBootstrap() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const enabled = useWishlistStore(anyShopAlertEnabled);

  useEffect(() => {
    syncBackgroundTask().catch(() => undefined);
  }, [isAuthenticated, enabled]);

  useEffect(() => {
    const check = () => {
      runWishlistCheck().catch(() => undefined);
    };
    // On app launch: wait for the first screen to finish loading before checking (don't compete with Shop for network/CPU).
    const startup = setTimeout(check, 4_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearTimeout(startup);
      sub.remove();
    };
  }, []);

  // Tapping a notification → opens the right account + screen. This hook handles both when the app is running and when
  // the notification launches the app from a fully closed state (cold start).
  // Account removed because the session expired → tell the user clearly instead of silently switching screens.
  useEffect(
    () =>
      onSessionExpired((riotId) =>
        Alert.alert(
          translate('Phiên đăng nhập hết hạn'),
          translate('Tài khoản {account} đã bị đăng xuất. Lịch sử shop vẫn được giữ — đăng nhập lại để xem tiếp.', {
            account: riotId,
          }),
          [
            { text: translate('Để sau'), style: 'cancel' },
            { text: translate('Đăng nhập lại'), onPress: () => router.push('/login') },
          ],
        ),
      ),
    [],
  );

  const lastResponse = Notifications.useLastNotificationResponse();
  const handledId = useRef<string | null>(null);
  useEffect(() => {
    if (!lastResponse) return;
    const id = lastResponse.notification.request.identifier;
    if (handledId.current === id) return;
    handledId.current = id;
    const data = lastResponse.notification.request.content.data;
    if (typeof data?.puuid === 'string' && isAccountUsable(data.puuid)) useAuthStore.getState().switchAccount(data.puuid);
    // Wait a tick so the navigator is ready when the app has just started.
    setTimeout(() => {
      if (data?.url === '/night-market') router.navigate('/night-market');
      else if (data?.url === '/contracts') router.navigate('/contracts');
      else if (data?.url === '/recap') router.navigate('/recap');
      else if (data?.url === '/accessories') router.navigate('/accessories');
      else if (data?.url === '/profile') router.navigate('/profile');
      else if (data?.url === '/login') router.navigate('/login');
      else if (data?.url === '/') router.navigate('/');
    }, 0);
    Notifications.clearLastNotificationResponseAsync?.().catch(() => undefined);
  }, [lastResponse]);

  return null;
}

// Render error on any screen → error screen + retry (no blank screen / app crash).
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';

export default function RootLayout() {
  const t = useT();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            // Only retry network errors / 5xx. Retrying 4xx errors (401 already has an interceptor, 403/404/429) doesn't help
            // and just piles requests onto Riot's unofficial API → easy to get the account flagged.
            retry: (failureCount, error) => {
              const status = isAxiosError(error) ? error.response?.status : undefined;
              if (status !== undefined && status < 500) return false;
              return failureCount < 2;
            },
            retryDelay: (attempt) => Math.min(30_000, 1_000 * 2 ** attempt),
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider value={valorantTheme}>
        <StatusBar style="light" />
        <AssetBootstrap />
        <WishlistAlertBootstrap />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: Colors.background },
            headerTintColor: Colors.text,
            headerTitleStyle: { fontWeight: '800' },
            contentStyle: { backgroundColor: Colors.background },
          }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="(auth)/login" options={{ title: t('Đăng nhập Riot'), presentation: 'modal' }} />
          <Stack.Screen name="skin/[uuid]" options={{ title: '', headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="accessories" options={{ title: t('Cửa hàng phụ kiện') }} />
          <Stack.Screen name="esports" options={{ title: t('Cửa hàng E-sports'), headerBackTitle: t('Cửa hàng') }} />
          <Stack.Screen name="all-shops" options={{ title: t('Shop mọi tài khoản'), headerBackTitle: t('Cửa hàng') }} />
          <Stack.Screen name="history" options={{ title: t('Lịch sử shop'), headerBackTitle: t('Cửa hàng') }} />
          <Stack.Screen name="matches" options={{ title: t('Lịch sử đấu'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="match/[id]" options={{ title: t('Chi tiết trận'), headerBackTitle: t('Lịch sử đấu') }} />
          <Stack.Screen name="analysis" options={{ title: t('Phân tích'), headerBackTitle: t('Lịch sử đấu') }} />
          <Stack.Screen name="contracts" options={{ title: t('Battle Pass & Nhiệm vụ'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="settings" options={{ title: t('Cài đặt'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="compare" options={{ title: t('So sánh skin'), headerBackTitle: t('Quay lại') }} />
          <Stack.Screen name="poster" options={{ title: t('Poster khoe skin'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="accessory-wishlist" options={{ title: t('Phụ kiện yêu thích'), headerBackTitle: t('Phụ kiện') }} />
          <Stack.Screen name="shop-rules" options={{ title: t('Luật báo shop tùy chỉnh'), headerBackTitle: t('Cài đặt') }} />
          <Stack.Screen name="collections" options={{ title: t('Bộ sưu tập theo chủ đề'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="recap" options={{ title: t('Tổng kết tháng'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="tools" options={{ title: t('Chuột & Tâm ngắm'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="pro" options={{ title: t('Gói Pro'), presentation: 'modal' }} />
        </Stack>
        <AppLockOverlay />
      </ThemeProvider>
    </QueryClientProvider>
  );
}
