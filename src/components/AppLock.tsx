import * as LocalAuthentication from 'expo-local-authentication';
import * as ScreenCapture from 'expo-screen-capture';
import { useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { translate, useT } from '@/i18n';
import { mmkvStateStorage } from '@/services/storage';

/** Leaving the app for longer than this requires unlocking again. */
const RELOCK_AFTER_MS = 30_000;


interface LockState {
  enabled: boolean;
  setEnabled: (enabled: boolean) => void;
}

/** "Lock app with Face ID / fingerprint" setting (Pro). */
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
 * Enable app lock: only if the device has Face ID / fingerprint / passcode and the user authenticates successfully right when enabling.
 * Returns a (translated) error message if it couldn't be enabled.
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

/** Shared "locked" state for the root lock layer and the cover inside modal screens. */
const useLockedStore = create<{ locked: boolean }>(() => ({
  // Lock immediately on app launch (if enabled) — read the saved state before rendering so the first frame doesn't leak content.
  locked: useAppLockStore.getState().enabled,
}));

let prompting = false;
/** Show Face ID / fingerprint; unlock on success. */
async function unlockApp(): Promise<void> {
  if (prompting) return;
  prompting = true;
  try {
    // The device has removed all Face ID / fingerprint / screen lock passcode → authentication is no longer possible.
    // Without disabling the lock, the user would be locked out of the app forever (the disable toggle is in Settings, behind the lock).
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
  // Once enabled, always lock, regardless of the current Pro state (a temporarily empty store response must not drop the lock).
  // Enabling the lock requires Pro; disabling is always allowed.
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

/** Full-app cover while locked. Placed in the root layout, above every screen. */
export function AppLockOverlay() {
  const { active, shown } = useLockShown();
  const leftAt = useRef<number | null>(null);
  // App not in the foreground (app switcher, Control Center, notification shade) → cover the content so the
  // iOS app-switcher snapshot / Android recents thumbnail never shows Riot ID, rank or shop.
  const [hidden, setHidden] = useState(AppState.currentState !== 'active');
  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener('change', (state) => setHidden(state !== 'active'));
    return () => sub.remove();
  }, [active]);

  // Android: while App Lock is on, block screenshots / screen recording and blank the recents thumbnail (FLAG_SECURE).
  useEffect(() => {
    if (!active) return;
    ScreenCapture.preventScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => undefined);
    return () => {
      ScreenCapture.allowScreenCaptureAsync(SCREEN_CAPTURE_KEY).catch(() => undefined);
    };
  }, [active]);

  // Left the app (background) for more than 30 seconds → lock again on return.
  useEffect(() => {
    if (!active) return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'background') leftAt.current = Date.now();
      if (state === 'active') {
        if (leftAt.current !== null && Date.now() - leftAt.current > RELOCK_AFTER_MS) {
          useLockedStore.setState({ locked: true });
        }
        leftAt.current = null;
        // Already locked (e.g. app was launched in the background by a background task) → prompt Face ID as soon as the user opens the app.
        if (useLockedStore.getState().locked) void unlockApp();
      }
    });
    return () => sub.remove();
  }, [active]);

  useEffect(() => {
    if (shown && AppState.currentState === 'active') void unlockApp();
  }, [shown]);

  if (shown) return <LockScreen />;
  if (active && hidden) return <PrivacyCover />;
  return null;
}

const SCREEN_CAPTURE_KEY = 'app-lock';

/** Plain cover (no unlock prompt) shown while the app is in the background. */
function PrivacyCover() {
  return (
    <View style={styles.overlay}>
      <Text style={styles.icon}>🔒</Text>
    </View>
  );
}

/**
 * Cover placed INSIDE screens opened as modals (Sign in, Pro): on iOS native modals are drawn above the root lock layer.
 * Only covers (doesn't close the screen) so an in-progress sign-in / payment isn't lost.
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
