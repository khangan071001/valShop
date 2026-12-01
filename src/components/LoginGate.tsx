import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Colors, Spacing } from '@/constants/theme';
import { useT } from '@/i18n';
import { useAuthStore } from '@/store/useAuthStore';

interface Props {
  title: string;
  children: ReactNode;
}

/** Hiển thị nút đăng nhập Riot thay cho nội dung cần tài khoản. */
export function LoginGate({ title, children }: Props) {
  const t = useT();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) return <>{children}</>;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.container}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{t('Đăng nhập tài khoản Riot để xem dữ liệu của bạn.')}</Text>
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => router.push('/login')}>
          <Text style={styles.buttonText}>{t('ĐĂNG NHẬP RIOT')}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background },
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.xxl, gap: Spacing.md },
  title: { color: Colors.text, fontSize: 28, fontWeight: '900', textTransform: 'uppercase', letterSpacing: 1 },
  description: { color: Colors.textMuted, fontSize: 15, textAlign: 'center' },
  button: {
    marginTop: Spacing.md,
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.md,
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: Colors.white, fontWeight: '900', letterSpacing: 1.5 },
});
