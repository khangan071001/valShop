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

const FEATURES: [string, string][] = [
  ['🛒', 'Shop hằng ngày, Chợ Đêm và số tiền cần nạp'],
  ['🔔', 'Báo ngay khi skin bạn thích lên shop'],
  ['📊', 'Lịch sử shop, trận đấu, rank và kho skin'],
];

/** Welcome screen when signed out: what the app does, privacy promise, Riot sign-in button. */
export function LoginGate({ title, children }: Props) {
  const t = useT();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  if (isAuthenticated) return <>{children}</>;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.container}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{t('Đăng nhập tài khoản Riot để xem dữ liệu của bạn.')}</Text>
        <View style={styles.features}>
          {FEATURES.map(([icon, text]) => (
            <View key={text} style={styles.feature}>
              <Text style={styles.featureIcon}>{icon}</Text>
              <Text style={styles.featureText}>{t(text)}</Text>
            </View>
          ))}
        </View>
        <Pressable
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          onPress={() => router.push('/login')}>
          <Text style={styles.buttonText}>{t('ĐĂNG NHẬP RIOT')}</Text>
        </Pressable>
        <Text style={styles.secure}>
          {t('🔒 Bạn đăng nhập trên trang chính thức của Riot. App không thấy và không lưu mật khẩu; phiên đăng nhập được mã hóa trên máy.')}
        </Text>
        <Pressable onPress={() => router.navigate('/arsenal')} hitSlop={10}>
          <Text style={styles.link}>{t('Xem Kho skin trước, không cần đăng nhập ›')}</Text>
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
  features: { alignSelf: 'stretch', gap: Spacing.sm, marginTop: Spacing.sm },
  feature: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  featureIcon: { fontSize: 20 },
  featureText: { color: Colors.text, fontSize: 14, fontWeight: '600', flex: 1 },
  secure: { color: Colors.textDim, fontSize: 12, textAlign: 'center', lineHeight: 18 },
  link: { color: Colors.accent, fontSize: 13, fontWeight: '700' },
  button: {
    marginTop: Spacing.md,
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.md,
  },
  pressed: { opacity: 0.8 },
  buttonText: { color: Colors.white, fontWeight: '900', letterSpacing: 1.5 },
});
