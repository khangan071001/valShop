import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, router, Stack, ThemeProvider, type Theme } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { Colors } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAssetIndex } from '@/services/assetMapper';
import { useOwnedWishlistCleanup } from '@/services/ownedItems';
// Import ở phạm vi module: đăng ký TaskManager.defineTask trước khi iOS đánh thức app ở nền.
import { configureNotificationHandler, runWishlistCheck, syncBackgroundTask } from '@/services/wishlistAlert';
import { useAuthStore } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';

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

/** Đồng bộ kho dữ liệu offline ngay khi mở app (cache MMKV hiển thị tức thì). */
function AssetBootstrap() {
  useAssetIndex();
  return null;
}

/**
 * Wishlist alert:
 * - Đăng ký / hủy tác vụ nền khi đăng nhập hoặc đổi cài đặt.
 * - Kiểm tra lại mỗi khi app trở về foreground (dự phòng vì iOS không đảm bảo giờ chạy nền).
 * - Nhấn thông báo → mở đúng màn hình.
 */
function WishlistAlertBootstrap() {
  useOwnedWishlistCleanup();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const enabled = useWishlistStore((s) => s.notificationsEnabled);

  useEffect(() => {
    syncBackgroundTask().catch(() => undefined);
  }, [isAuthenticated, enabled]);

  useEffect(() => {
    const check = () => {
      runWishlistCheck().catch(() => undefined);
    };
    check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    const sub = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data;
      // Thông báo của tài khoản khác → chuyển sang tài khoản đó trước khi mở shop.
      if (typeof data?.puuid === 'string') useAuthStore.getState().switchAccount(data.puuid);
      const url = data?.url;
      if (url === '/night-market') router.navigate('/night-market');
      else if (url === '/') router.navigate('/');
    });
    return () => sub.remove();
  }, []);

  return null;
}

export default function RootLayout() {
  const t = useT();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 2, refetchOnWindowFocus: false } },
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
          <Stack.Screen name="matches" options={{ title: t('Lịch sử đấu'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="contracts" options={{ title: t('Battle Pass & Nhiệm vụ'), headerBackTitle: t('Hồ sơ') }} />
          <Stack.Screen name="settings" options={{ title: t('Cài đặt'), headerBackTitle: t('Hồ sơ') }} />
        </Stack>
      </ThemeProvider>
    </QueryClientProvider>
  );
}
