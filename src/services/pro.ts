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

/** Last record "verified as Pro" — only so opening the app offline doesn't get temporarily locked. */
const CACHE_KEY = 'pro.entitled';
/** Dev builds only: enable fake Pro to test the UI without a store (emulator). Has no effect in release builds. */
const DEV_OVERRIDE_KEY = 'pro.devOverride';
/** Number of consecutive checks where the store returned no Pro transaction (counted per app run). */
const MISS_KEY = 'pro.missCount';
let missCountedThisSession = false;

type StoreStatus = 'idle' | 'connecting' | 'ready' | 'unavailable';

interface ProState {
  /** Current Pro entitlement (verified with the store, or the last record when offline). */
  isPro: boolean;
  status: StoreStatus;
  /** Display price for the App Store / Play account's country (e.g. "99.000 ₫"). */
  price: string | null;
  busy: 'purchase' | 'restore' | null;
  /** Latest error message (to show to the user), null if none. */
  error: string | null;
}

export const useProStore = create<ProState>(() => ({
  isPro: (__DEV__ && appStorage.getBoolean(DEV_OVERRIDE_KEY)) || appStorage.getBoolean(CACHE_KEY) === true,
  status: 'idle',
  price: null,
  busy: null,
  error: null,
}));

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
  // Lost Pro (refunded) → the next app launch reverts to the default color.
  if (!value) {
    setAccentId('red');
    setAmoled(false);
    resetAppIconQuietly();
  }
  const dev = __DEV__ && appStorage.getBoolean(DEV_OVERRIDE_KEY) === true;
  useProStore.setState({ isPro: value || dev });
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
  useProStore.setState({ isPro: enabled || appStorage.getBoolean(CACHE_KEY) === true });
}

export async function stopPro(): Promise<void> {
  subs.forEach((s) => s.remove());
  subs = [];
  started = false;
  startPromise = null; // the next startPro() must actually reconnect
  await endConnection().catch(() => undefined);
}
