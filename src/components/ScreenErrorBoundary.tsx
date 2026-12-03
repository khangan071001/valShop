import type { ErrorBoundaryProps } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { ErrorState } from '@/components/ui/StateView';
import { Colors } from '@/constants/theme';
import { translate } from '@/i18n';

/**
 * Màn lỗi khi một màn hình gặp lỗi lúc vẽ (dữ liệu lạ từ API, cache hỏng…): hiện thông báo + "Thử lại"
 * thay vì trắng màn / đóng app. Dùng làm `export { ErrorBoundary }` trong các file route.
 */
export function ScreenErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View style={styles.screen}>
      <ErrorState message={translate('Có lỗi khi hiển thị màn hình này.')} onRetry={() => void retry()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background, justifyContent: 'center' },
});
