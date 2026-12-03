import * as LocalAuthentication from 'expo-local-authentication';
import { router, usePathname } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { translate, useT } from '@/i18n';
import { useProStore } from '@/services/pro';
import { mmkvStateStorage } from '@/services/storage';

/** Rời app lâu hơn mức này thì phải mở khóa lại. */
const RELOCK_AFTER_MS = 30_000;

/**
 * Màn mở dạng modal (presentation: 'modal' trong _layout). Trên iOS, modal native được vẽ ĐÈ lên lớp khóa
 * → khi khóa thì đóng các màn này trước.
 */
const MODAL_PATHS = new Set(['/login', '/pro']);

interface LockState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

/** Cài đặt "Khóa app bằng Face ID / vân tay" (Pro). */
export const useAppLockStore = create<LockState>()(
  persist(
    (set) => ({
      enabled: false,
      setEnabled: (enabled) => set({ enabled }),
    }),
    { name: 'appLock', version: 1, storage: createJSONStorage(() => mmkvStateStorage) },
  ),
);

/**
 * Bật khóa app: chỉ khi máy có Face ID / vân tay / mã máy và người dùng xác thực thành công ngay lúc bật.
 * Trả về thông báo lỗi (đã dịch) nếu không bật được.
 */
export async function enableAppLock(): Promise<string | null> {
  const level = await LocalAuthentication.getEnrolledLevelAsync();
  if (level === LocalAuthentication.SecurityLevel.NONE) {
    return translate('Máy chưa cài Face ID, vân tay hoặc mã khóa màn hình.');
  }
  const res = await LocalAuthentication.authenticateAsync({
    promptMessage: translate('Xác nhận để bật khóa app'),
    cancelLabel: translate('Hủy'),
  });
  if (!res.success) return translate('Chưa xác thực được — khóa app chưa bật.');
  useAppLockStore.getState().setEnabled(true);
  return null;
}

/** Màn che toàn app khi đang khóa. Đặt ở root layout, trên cùng mọi màn hình. */
export function AppLockOverlay() {
  const t = useT();
  const enabled = useAppLockStore((s) => s.enabled);
  const isPro = useProStore((s) => s.isPro);
  const active = enabled && isPro;
  // Khóa ngay khi mở app (nếu đã bật) — đọc trạng thái lưu trước khi vẽ để không lộ nội dung khung hình đầu.
  const [locked, setLocked] = useState(() => useAppLockStore.getState().enabled);
  const leftAt = useRef<number | null>(null);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: translate('Mở khóa Valo Shop Tracker'),
        cancelLabel: translate('Hủy'),
      });
      if (res.success) setLocked(false);
    } finally {
      prompting.current = false;
    }
  }, []);

  // Rời app (nền) quá 30 giây → khóa lại khi quay về.
  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active' && leftAt.current !== null) {
        if (Date.now() - leftAt.current > RELOCK_AFTER_MS) setLocked(true);
        leftAt.current = null;
      }
    });
    return () => sub.remove();
  }, [active]);

  const shown = active && locked;
  useEffect(() => {
    if (shown && AppState.currentState === 'active') void unlock();
  }, [shown, unlock]);

  const pathname = usePathname();
  useEffect(() => {
    if (shown && MODAL_PATHS.has(pathname) && router.canGoBack()) router.back();
  }, [shown, pathname]);

  if (!shown) return null;
  return (
    <View style={styles.overlay}>
      <Text style={styles.icon}>🔒</Text>
      <Text style={styles.title}>{t('VALO SHOP TRACKER')}</Text>
      <Text style={styles.caption}>{t('App đang khóa')}</Text>
      <Pressable onPress={unlock} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.buttonText}>{t('MỞ KHÓA')}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.md,
    zIndex: 1000,
    elevation: 1000,
  },
  icon: { fontSize: 48 },
  title: { ...Type.title, letterSpacing: 2 },
  caption: { ...Type.caption },
  button: {
    marginTop: Spacing.lg,
    backgroundColor: Colors.accent,
    borderRadius: Radius.sm,
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
  },
  buttonText: { color: Colors.white, fontWeight: '900', letterSpacing: 2 },
  pressed: { opacity: 0.8 },
});
