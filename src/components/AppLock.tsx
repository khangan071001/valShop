import * as LocalAuthentication from 'expo-local-authentication';
import { useEffect, useRef } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { translate, useT } from '@/i18n';
import { mmkvStateStorage } from '@/services/storage';

/** Rời app lâu hơn mức này thì phải mở khóa lại. */
const RELOCK_AFTER_MS = 30_000;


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

/** Trạng thái "đang khóa" dùng chung cho lớp khóa ở root và lớp che trong các màn modal. */
const useLockedStore = create<{ locked: boolean }>(() => ({
  // Khóa ngay khi mở app (nếu đã bật) — đọc trạng thái lưu trước khi vẽ để không lộ nội dung khung hình đầu.
  locked: useAppLockStore.getState().enabled,
}));

let prompting = false;
/** Hiện Face ID / vân tay; thành công thì mở khóa. */
async function unlockApp(): Promise<void> {
  if (prompting) return;
  prompting = true;
  try {
    // Máy đã gỡ hết Face ID / vân tay / mã khóa màn hình → không thể xác thực được nữa.
    // Không tắt khóa thì người dùng bị khóa ngoài app vĩnh viễn (nút tắt khóa nằm trong Cài đặt, sau lớp khóa).
    if ((await LocalAuthentication.getEnrolledLevelAsync()) === LocalAuthentication.SecurityLevel.NONE) {
      useAppLockStore.getState().setEnabled(false);
      useLockedStore.setState({ locked: false });
      return;
    }
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage: translate('Mở khóa Valo Shop Tracker'),
      cancelLabel: translate('Hủy'),
    });
    if (res.success) useLockedStore.setState({ locked: false });
  } finally {
    prompting = false;
  }
}

function useLockShown() {
  // Đã bật thì luôn khóa, KHÔNG phụ thuộc trạng thái Pro lúc này (cửa hàng trả về rỗng tạm thời không được làm mất khóa).
  // Bật khóa mới cần Pro; tắt thì lúc nào cũng được.
  const enabled = useAppLockStore((s) => s.enabled);
  const locked = useLockedStore((s) => s.locked);
  return { active: enabled, shown: enabled && locked };
}

function LockScreen() {
  const t = useT();
  return (
    <View style={styles.overlay}>
      <Text style={styles.icon}>🔒</Text>
      <Text style={styles.title}>{t('VALO SHOP TRACKER')}</Text>
      <Text style={styles.caption}>{t('App đang khóa')}</Text>
      <Pressable onPress={() => void unlockApp()} style={({ pressed }) => [styles.button, pressed && styles.pressed]}>
        <Text style={styles.buttonText}>{t('MỞ KHÓA')}</Text>
      </Pressable>
    </View>
  );
}

/** Màn che toàn app khi đang khóa. Đặt ở root layout, trên cùng mọi màn hình. */
export function AppLockOverlay() {
  const { active, shown } = useLockShown();
  const leftAt = useRef<number | null>(null);

  // Rời app (nền) quá 30 giây → khóa lại khi quay về.
  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active') {
        if (leftAt.current !== null && Date.now() - leftAt.current > RELOCK_AFTER_MS) {
          useLockedStore.setState({ locked: true });
        }
        leftAt.current = null;
        // Đang khóa sẵn (vd. app được khởi động ở nền bởi tác vụ nền) → hỏi Face ID ngay khi người dùng mở app.
        if (useLockedStore.getState().locked) void unlockApp();
      }
    });
    return () => sub.remove();
  }, [active]);

  useEffect(() => {
    if (shown && AppState.currentState === 'active') void unlockApp();
  }, [shown]);

  return shown ? <LockScreen /> : null;
}

/**
 * Lớp che đặt TRONG các màn mở dạng modal (Đăng nhập, Gói Pro): trên iOS modal native được vẽ đè lên lớp khóa ở root.
 * Chỉ che (không đóng màn) để không mất bước đăng nhập / thanh toán đang làm dở.
 */
export function AppLockCover() {
  const { shown } = useLockShown();
  return shown ? <LockScreen /> : null;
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
