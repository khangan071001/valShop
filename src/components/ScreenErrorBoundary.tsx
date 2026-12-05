import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { ErrorState } from '@/components/ui/StateView';
import { Colors } from '@/constants/theme';
import { translate } from '@/i18n';
import { reportError } from '@/services/crashReporting';

/**
 * Màn lỗi khi một màn hình gặp lỗi lúc vẽ (dữ liệu lạ từ API, cache hỏng…): hiện thông báo + "Thử lại"
 * thay vì trắng màn / đóng app. Dùng làm `export { ErrorBoundary }` trong các file route.
 */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // Gửi lỗi (đã lọc dữ liệu riêng tư) để biết màn nào lỗi ngoài thực tế.
  useEffect(() => {
    reportError(error);
  }, [error]);
  return (
    <View style={styles.screen}>
      <ErrorState message={translate('Có lỗi khi hiển thị màn hình này.')} onRetry={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, justifyContent: 'center' },
});
