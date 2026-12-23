import * as SecureStore from 'expo-secure-store';
import {
  endConnection,
  fetchProducts,
  finishTransaction,
  getAvailablePurchases,
  initConnection,
  isUserCancelledError,
  purchaseErrorListener,
  purchaseUpdatedListener,
  requestPurchase,
  restorePurchases,
  type Purchase,
} from 'expo-iap';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { translate } from '@/i18n';
import { appStorage } from '@/services/storage';
import { setAccentId, setAmoled } from '@/constants/theme';
import { resetAppIconQuietly } from '@/services/appIcon';
import { getAccounts } from '@/store/useAuthStore';

/**
 * Product ID for "Pro lifetime" (Non-Consumable). This exact ID must be created in App Store Connect
 * (and Google Play Console if shipping on Android). The price comes from the store; the app never hardcodes it.
 */
export const PRO_PRODUCT_ID = 'com.valoshoptracker.app.pro';

/** Free tier: max number of Riot accounts and number of days of shop history that can be viewed. */
export const FREE_ACCOUNT_LIMIT = 2;
export const FREE_HISTORY_DAYS = 30;
/** First-install free Pro trial length (days). No card required, no auto-charge — reverts to Free after 7 days. */
export const PRO_TRIAL_DAYS = 7;

const DAY_MS = 86_400_000;
const TRIAL_DURATION_MS = PRO_TRIAL_DAYS * DAY_MS;
/** Build-time switch (e.g. personal sideload IPA build) to temporarily unlock full Pro without IAP. */
const UNLOCK_PRO_BUILD = process.env.EXPO_PUBLIC_UNLOCK_PRO === 'true';

/** Last record "verified as Pro" — only so opening the app offline doesn't get temporarily locked. */
const CACHE_KEY = 'pro.entitled';
/** Dev builds only: enable fake Pro to test the UI without a store (emulator). Has no effect in release builds. */
const DEV_OVERRIDE_KEY = 'pro.devOverride';
/** First-launch timestamp for the 7-day Pro trial (mirrored in Keychain on iOS so reinstalling doesn't reset it). */
const TRIAL_START_KEY = 'pro.trialStartedAt';
/** Highest wall-clock timestamp seen during the trial — prevents extending the trial by setting the device clock back. */
const TRIAL_SEEN_KEY = 'pro.trialLastSeenAt';
const TRIAL_SECURE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
};
/** Number of consecutive checks where the store returned no Pro transaction (counted per app run). */
const MISS_KEY = 'pro.missCount';
let missCountedThisSession = false;

type StoreStatus = 'idle' | 'connecting' | 'ready' | 'unavailable';

interface ProState {
  /** Current Pro access (paid Pro OR active 7-day trial). */
  isPro: boolean;
  /** Paid lifetime Pro entitlement (verified with the store, or dev override). */
  isPaidPro: boolean;
  /** Currently in the 7-day free trial (false once paid Pro is active or trial expires). */
  isTrial: boolean;
  /** Unix ms when the 7-day trial ends (null if not initialized). */
  trialEndsAt: number | null;
  /** Rounded-up days remaining in the trial (0 if expired or paid). */
  trialDaysLeft: number;
  status: StoreStatus;
  /** Display price for the App Store / Play account's country (e.g. "99.000 ₫"). */
  price: string | null;
  busy: 'purchase' | 'restore' | null;
  /** Latest error message (to show to the user), null if none. */
  error: string | null;
}

function readStoredTimestamp(key: string): number | null {
  const n = appStorage.getNumber(key);
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : null;
}

function computeAccessState(now = Date.now()): Pick<ProState, 'isPro' | 'isPaidPro' | 'isTrial' | 'trialEndsAt' | 'trialDaysLeft'> {
  const isPaidPro =
    UNLOCK_PRO_BUILD ||
    (__DEV__ && appStorage.getBoolean(DEV_OVERRIDE_KEY) === true) ||
    appStorage.getBoolean(CACHE_KEY) === true;

  let startedAt = readStoredTimestamp(TRIAL_START_KEY);
  if (startedAt === null) {
    startedAt = now;
    appStorage.set(TRIAL_START_KEY, startedAt);
  }

  const prevSeen = readStoredTimestamp(TRIAL_SEEN_KEY) ?? startedAt;
  const effectiveNow = Math.max(now, prevSeen);
  if (effectiveNow > prevSeen) appStorage.set(TRIAL_SEEN_KEY, effectiveNow);

  const trialEndsAt = startedAt + TRIAL_DURATION_MS;
  const remainingMs = Math.max(0, trialEndsAt - effectiveNow);
  const isTrial = !isPaidPro && remainingMs > 0;
  const trialDaysLeft = isTrial ? Math.max(1, Math.ceil(remainingMs / DAY_MS)) : 0;

  return {
    isPro: isPaidPro || isTrial,
    isPaidPro,
    isTrial,
    trialEndsAt,
    trialDaysLeft,
  };
}

export const useProStore = create<ProState>(() => ({
  ...computeAccessState(),
  status: 'idle',
  price: null,
  busy: null,
  error: null,
}));

function resetProVisuals() {
  setAccentId('red');
  setAmoled(false);
  resetAppIconQuietly();
}

/**
 * Re-evaluate the 7-day trial clock (call on app foreground).
 * If the trial just expired and the user hasn't bought Pro, revert Pro-only visuals cleanly.
 */
export function refreshTrialStatus(now = Date.now()): void {
  const wasPro = useProStore.getState().isPro;
  const next = computeAccessState(now);
  if (wasPro && !next.isPro) resetProVisuals();
  useProStore.setState(next);
}

/**
 * Sync the trial start timestamp with SecureStore (iOS Keychain / Android Keystore):
 * - If Keychain already holds an earlier start date (app was reinstalled on iOS), adopt it so reinstalling can't reset the 7 days.
 * - Otherwise persist the local start date to Keychain.
 */
export async function initProTrial(now = Date.now()): Promise<void> {
  refreshTrialStatus(now);
  if (Platform.OS === 'web') return;
  try {
    const raw = await SecureStore.getItemAsync(TRIAL_START_KEY, TRIAL_SECURE_OPTIONS);
    const keychainStart = raw ? Number(raw) : NaN;
    const localStart = readStoredTimestamp(TRIAL_START_KEY) ?? now;
    if (Number.isFinite(keychainStart) && keychainStart > 0 && keychainStart < localStart) {
      appStorage.set(TRIAL_START_KEY, keychainStart);
      refreshTrialStatus(now);
    } else if (!Number.isFinite(keychainStart) || keychainStart <= 0) {
      await SecureStore.setItemAsync(TRIAL_START_KEY, String(localStart), TRIAL_SECURE_OPTIONS);
    }
  } catch {
    // Keychain unavailable (e.g. device locked on background wake) — keep local MMKV timestamp.
  }
}

/**
 * Whether an account is usable: Pro → every account; free tier → the FREE_ACCOUNT_LIMIT earliest-added accounts
 * (Pro expired but many saved accounts remain).
 */
export function isAccountUsable(puuid: string): boolean {
  if (useProStore.getState().isPro) return true;
  return [...getAccounts()]
    .sort((a, b) => a.addedAt - b.addedAt)
    .slice(0, FREE_ACCOUNT_LIMIT)
    .some((a) => a.puuid === puuid);
}

/** Read the Pro entitlement outside React (background task, services). */
export const isProNow = () => useProStore.getState().isPro;

function setEntitled(value: boolean) {
  appStorage.set(CACHE_KEY, value);
  if (value) appStorage.set(MISS_KEY, 0);
  const next = computeAccessState();
  // Lost Pro (refunded and trial is also over) → revert Pro-only visuals to defaults.
  if (!next.isPro) resetProVisuals();
  useProStore.setState(next);
}

const isProProduct = (p: Purchase) =>
  p.productId === PRO_PRODUCT_ID || (p as { ids?: string[] | null }).ids?.includes(PRO_PRODUCT_ID) === true;
const isProPurchase = (p: Purchase) => isProProduct(p) && p.purchaseState === 'purchased';

/**
 * Reconcile with the store: StoreKit 2 / Play Billing only return transactions whose signature the platform verified.
 * No Pro transaction found → revoke the entitlement (e.g. refunded).
 */
async function refreshEntitlement(): Promise<void> {
  const purchases = (await getAvailablePurchases()) ?? [];
  if (purchases.some(isProPurchase)) {
    appStorage.set(MISS_KEY, 0);
    setEntitled(true);
  } else {
    // An empty list may only be temporary (switched Google Play account, store not finished syncing) →
    // only revoke saved Pro after 2 consecutive checks that both find no transaction (e.g. refunded).
    if (appStorage.getBoolean(CACHE_KEY) !== true) {
      setEntitled(false); // never had Pro — no need to count
      return;
    }
    // Each app run counts at most ONCE (tapping Restore repeatedly doesn't accumulate).
    if (!missCountedThisSession) {
      missCountedThisSession = true;
      appStorage.set(MISS_KEY, (appStorage.getNumber(MISS_KEY) ?? 0) + 1);
    }
    if ((appStorage.getNumber(MISS_KEY) ?? 0) >= 2) setEntitled(false);
  }
  // Google automatically REFUNDS transactions not acknowledged within 3 days (e.g. app killed right after purchase,
  // before finishTransaction could run) → acknowledge them here to catch up.
  for (const p of purchases) {
    if (isProPurchase(p) && (p as { isAcknowledgedAndroid?: boolean | null }).isAcknowledgedAndroid === false) {
      await finishTransaction({ purchase: p, isConsumable: false }).catch(() => undefined);
    }
  }
}

let started = false;
let subs: { remove: () => void }[] = [];

/** Connect to the store, fetch the price, check the Pro entitlement. Call once after the app has shown its first screen. */
export function startPro(): Promise<void> {
  // Concurrent calls (app launch + opening the Pro screen + tapping Restore) share a single connection.
  if (startPromise) return startPromise;
  startPromise = startProOnce().finally(() => {
    // Connection failed → allow retrying next time.
    if (!started) startPromise = null;
  });
  return startPromise;
}
let startPromise: Promise<void> | null = null;

async function startProOnce(): Promise<void> {
  if (started) return;
  started = true;
  useProStore.setState({ status: 'connecting' });
  try {
    await initConnection();
  } catch {
    // No store available (emulator without Google Play, not signed in to the App Store…): keep the saved entitlement.
    started = false;
    useProStore.setState({ status: 'unavailable' });
    return;
  }

  subs = [
    purchaseUpdatedListener(async (purchase) => {
      if (!isProProduct(purchase)) return;
      if (purchase.purchaseState !== 'purchased') {
        // Payment pending (e.g. paying cash at a convenience store): re-enable the buy button; Pro unlocks once Google confirms.
        useProStore.setState({ busy: null, error: translate('Giao dịch đang chờ thanh toán — Pro sẽ tự mở khi hoàn tất.') });
        return;
      }
      setEntitled(true);
      useProStore.setState({ busy: null, error: null });
      // An acknowledge error doesn't lose Pro: on the next launch refreshEntitlement() will acknowledge it.
      await finishTransaction({ purchase, isConsumable: false }).catch(() => undefined);
    }),
    purchaseErrorListener((error) => {
      useProStore.setState({
        busy: null,
        error: isUserCancelledError(error) ? null : error.message || translate('Không mua được, vui lòng thử lại.'),
      });
    }),
  ];

  try {
    const products = await fetchProducts({ skus: [PRO_PRODUCT_ID], type: 'in-app' });
    const product = (products ?? []).find((p) => p.id === PRO_PRODUCT_ID);
    useProStore.setState({ status: 'ready', price: product?.displayPrice ?? null });
  } catch {
    useProStore.setState({ status: 'ready' });
  }

  await refreshEntitlement().catch(() => undefined);
}

/**
 * Opening the Pro screen / tapping Restore: if the store connection at app launch failed (offline, Play not ready)
 * or the price wasn't fetched yet, retry — don't make the user kill and reopen the app.
 */
export async function ensureStoreReady(): Promise<void> {
  // Still connecting (from app launch) → wait for it before restoring / buying; don't run before the store is ready.
  if (startPromise) await startPromise.catch(() => undefined);
  if (!started) {
    await startPro();
    return;
  }
  const { status, price } = useProStore.getState();
  if (status === 'ready' && !price) {
    try {
      const products = await fetchProducts({ skus: [PRO_PRODUCT_ID], type: 'in-app' });
      const product = (products ?? []).find((p) => p.id === PRO_PRODUCT_ID);
      if (product) useProStore.setState({ price: product.displayPrice ?? null });
    } catch {
      // still offline — leave as is
    }
  }
}

/** Open the Apple / Google payment sheet. The result arrives via purchaseUpdatedListener. */
export async function buyPro(): Promise<void> {
  if (useProStore.getState().busy) return;
  useProStore.setState({ busy: 'purchase', error: null });
  try {
    await requestPurchase({
      request: { apple: { sku: PRO_PRODUCT_ID }, google: { skus: [PRO_PRODUCT_ID] } },
      type: 'in-app',
    });
  } catch (err) {
    useProStore.setState({
      busy: null,
      error: isUserCancelledError(err) ? null : translate('Không mở được cửa hàng. Vui lòng thử lại.'),
    });
  }
}

/** "Restore purchases" (required by Apple): resync transactions bought with the Apple ID / Google account. */
export async function restorePro(): Promise<boolean> {
  useProStore.setState({ busy: 'restore', error: null });
  try {
    await ensureStoreReady();
    await restorePurchases();
    await refreshEntitlement();
    return useProStore.getState().isPro;
  } catch {
    useProStore.setState({ error: translate('Không khôi phục được. Kiểm tra kết nối và thử lại.') });
    return false;
  } finally {
    useProStore.setState({ busy: null });
  }
}

/** Dev builds only: toggle fake Pro to test the UI. */
export function setDevPro(enabled: boolean): void {
  if (!__DEV__) return;
  appStorage.set(DEV_OVERRIDE_KEY, enabled);
  useProStore.setState(computeAccessState());
}

/** Dev builds only: expire or restart the 7-day trial so Free / Trial / Paid states can all be tested. */
export function setDevTrialExpired(expired: boolean): void {
  if (!__DEV__) return;
  const now = Date.now();
  appStorage.set(TRIAL_START_KEY, expired ? now - TRIAL_DURATION_MS - DAY_MS : now);
  appStorage.set(TRIAL_SEEN_KEY, now);
  refreshTrialStatus(now);
}

export async function stopPro(): Promise<void> {
  subs.forEach((s) => s.remove());
  subs = [];
  started = false;
  startPromise = null; // the next startPro() must actually reconnect
  await endConnection().catch(() => undefined);
}
