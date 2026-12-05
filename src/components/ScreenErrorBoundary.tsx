import type { ErrorBoundaryProps } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { ErrorState } from '@/components/ui/StateView';
import { Colors } from '@/constants/theme';
import { translate } from '@/i18n';
import { reportError } from '@/services/crashReporting';

/**
 * Error screen when a screen fails while rendering (unexpected API data, corrupted cache…): shows a message + "Retry"
 * instead of a blank screen / app crash. Used as `export { ErrorBoundary }` in route files.
 */
export function ScreenErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  // Report the error (private data filtered out) to know which screens fail in the wild.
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
