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
import { pruneMatchCache } from '@/services/matchCache';
import { writeQueryCache } from '@/services/queryCache';
import { onStorefrontFetched } from '@/services/shopHistory';
import { useRankWidgetSync } from '@/services/rankWidget';
import { isAccountUsable, startPro } from '@/services/pro';
import { recordAppOpen } from '@/services/streak';
// Import ở phạm vi module: đăng ký TaskManager.defineTask trước khi iOS đánh thức app ở nền.
import { configureNotificationHandler, runWishlistCheck, syncBackgroundTask } from '@/services/wishlistAlert';
import { useAuthStore } from '@/store/useAuthStore';
import { anyShopAlertEnabled, useWishlistStore } from '@/store/useWishlistStore';
import { initCrashReporting } from '@/services/crashReporting';

// Báo lỗi ẩn danh (chỉ bản phát hành có DSN) — khởi tạo sớm nhất để bắt cả lỗi lúc mở app.
initCrashReporting();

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
  // Shop tải từ lần kiểm tra thông báo (mở / quay lại app) → đưa luôn vào cache của màn Shop.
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
  // Kết nối App Store / Google Play để kiểm tra quyền Pro — trễ 2,5 giây, không làm chậm lúc mở app.
  useEffect(() => {
    const id = setTimeout(() => {
      startPro().catch(() => undefined);
    }, 2_500);
    // Dọn cache trận cũ khi app đã rảnh (tối đa 1 lần/ngày).
    const prune = setTimeout(() => {
      try {
        pruneMatchCache();
      } catch {
        // bỏ qua
      }
    }, 15_000);
    return () => {
      clearTimeout(id);
      clearTimeout(prune);
    };
  }, []);
  // Chuỗi ngày: ghi nhận mỗi lần người dùng mở app (tác vụ nền không đi qua đây).
  useEffect(() => {
    recordAppOpen();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') recordAppOpen();
    });
    return () => sub.remove();
  }, []);
  return null;
}

/**
 * Wishlist alert:
 * - Đăng ký / hủy tác vụ nền khi đăng nhập hoặc đổi cài đặt.
 * - Kiểm tra lại mỗi khi app trở về foreground (dự phòng vì iOS không đảm bảo giờ chạy nền).
 * - Nhấn thông báo → mở đúng màn hình.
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
    // Lúc mở app: chờ màn hình đầu tiên tải xong rồi mới kiểm tra (không tranh mạng/CPU với Shop).
    const startup = setTimeout(check, 4_000);
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') check();
    });
    return () => {
      clearTimeout(startup);
      sub.remove();
    };
  }, []);

  // Nhấn thông báo → mở đúng tài khoản + màn hình. Hook này xử lý cả khi app đang chạy lẫn khi
  // thông báo làm app khởi động từ trạng thái tắt hẳn (cold start).
  // Tài khoản bị gỡ vì phiên hết hạn → báo rõ cho người dùng thay vì lặng lẽ chuyển màn hình.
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
    // Đợi một nhịp để navigator sẵn sàng khi app vừa khởi động.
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

// Lỗi khi vẽ ở bất kỳ màn nào → màn báo lỗi + thử lại (không trắng màn / đóng app).
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';

export default function RootLayout() {
  const t = useT();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            refetchOnWindowFocus: false,
            // Chỉ thử lại lỗi mạng / 5xx. Lỗi 4xx (401 đã có interceptor, 403/404/429) thử lại không giúp gì
            // mà còn dồn request vào API không chính thức của Riot → dễ bị gắn cờ tài khoản.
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
