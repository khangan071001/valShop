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
 * Mã sản phẩm "Pro trọn đời" (Non-Consumable). Phải tạo đúng mã này trong App Store Connect
 * (và Google Play Console nếu phát hành Android). Giá do cửa hàng trả về, app không tự ghi giá.
 */
export const PRO_PRODUCT_ID = 'com.valoshoptracker.app.pro';

/** Bản miễn phí: số tài khoản Riot tối đa và số ngày lịch sử shop được xem. */
export const FREE_ACCOUNT_LIMIT = 2;
export const FREE_HISTORY_DAYS = 30;

/** Bản ghi gần nhất "đã xác minh là Pro" — chỉ để mở app offline không bị khóa tạm thời. */
const CACHE_KEY = 'pro.entitled';
/** Chỉ bản dev: bật Pro giả để thử giao diện khi không có cửa hàng (máy ảo). Không có tác dụng ở bản phát hành. */
const DEV_OVERRIDE_KEY = 'pro.devOverride';
/** Số lần kiểm tra liên tiếp cửa hàng không trả về giao dịch Pro (đếm theo phiên chạy app). */
const MISS_KEY = 'pro.missCount';
let missCountedThisSession = false;

type StoreStatus = 'idle' | 'connecting' | 'ready' | 'unavailable';

interface ProState {
  /** Quyền Pro hiện tại (đã xác minh với cửa hàng, hoặc bản ghi gần nhất khi offline). */
  isPro: boolean;
  status: StoreStatus;
  /** Giá hiển thị theo quốc gia của tài khoản App Store / Play (vd. "99.000 ₫"). */
  price: string | null;
  busy: 'purchase' | 'restore' | null;
  /** Thông báo lỗi gần nhất (để hiện cho người dùng), null nếu không có. */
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
 * Tài khoản có được dùng không: Pro → mọi tài khoản; bản miễn phí → FREE_ACCOUNT_LIMIT tài khoản thêm sớm nhất
 * (hết Pro mà vẫn còn nhiều tài khoản đã lưu).
 */
export function isAccountUsable(puuid: string): boolean {
  if (useProStore.getState().isPro) return true;
  return [...getAccounts()]
    .sort((a, b) => a.addedAt - b.addedAt)
    .slice(0, FREE_ACCOUNT_LIMIT)
    .some((a) => a.puuid === puuid);
}

/** Đọc quyền Pro ngoài React (tác vụ nền, service). */
export const isProNow = () => useProStore.getState().isPro;

function setEntitled(value: boolean) {
  appStorage.set(CACHE_KEY, value);
  if (value) appStorage.set(MISS_KEY, 0);
  // Mất quyền Pro (hoàn tiền) → lần mở app sau trở về màu mặc định.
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
 * Đối chiếu với cửa hàng: StoreKit 2 / Play Billing chỉ trả về giao dịch đã được nền tảng xác minh chữ ký.
 * Không thấy giao dịch Pro → thu hồi quyền (vd. đã hoàn tiền).
 */
async function refreshEntitlement(): Promise<void> {
  const purchases = (await getAvailablePurchases()) ?? [];
  if (purchases.some(isProPurchase)) {
    appStorage.set(MISS_KEY, 0);
    setEntitled(true);
  } else {
    // Danh sách rỗng có thể chỉ là tạm thời (đổi tài khoản Google Play, cửa hàng chưa đồng bộ xong) →
    // chỉ thu hồi Pro đã lưu sau 2 lần kiểm tra liên tiếp đều không thấy giao dịch (vd. đã hoàn tiền).
    if (appStorage.getBoolean(CACHE_KEY) !== true) {
      setEntitled(false); // vốn không có Pro — không cần đếm
      return;
    }
    // Mỗi phiên chạy app chỉ đếm tối đa MỘT lần (Khôi phục nhiều lần liền không được cộng dồn).
    if (!missCountedThisSession) {
      missCountedThisSession = true;
      appStorage.set(MISS_KEY, (appStorage.getNumber(MISS_KEY) ?? 0) + 1);
    }
    if ((appStorage.getNumber(MISS_KEY) ?? 0) >= 2) setEntitled(false);
  }
  // Google tự HOÀN TIỀN giao dịch chưa được xác nhận sau 3 ngày (vd. app bị tắt ngay sau khi mua,
  // trước khi kịp finishTransaction) → xác nhận bù ở đây.
  for (const p of purchases) {
    if (isProPurchase(p) && (p as { isAcknowledgedAndroid?: boolean | null }).isAcknowledgedAndroid === false) {
      await finishTransaction({ purchase: p, isConsumable: false }).catch(() => undefined);
    }
  }
}

let started = false;
let subs: { remove: () => void }[] = [];

/** Kết nối cửa hàng, lấy giá, kiểm tra quyền Pro. Gọi một lần sau khi app đã hiện màn đầu tiên. */
export function startPro(): Promise<void> {
  // Gọi trùng lúc (mở app + mở màn Pro + bấm Khôi phục) dùng chung một lần kết nối.
  if (startPromise) return startPromise;
  startPromise = startProOnce().finally(() => {
    // Kết nối thất bại → cho phép thử lại lần sau.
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
    // Không có cửa hàng (máy ảo không có Google Play, chưa đăng nhập App Store…): giữ quyền đã lưu.
    started = false;
    useProStore.setState({ status: 'unavailable' });
    return;
  }

  subs = [
    purchaseUpdatedListener(async (purchase) => {
      if (!isProProduct(purchase)) return;
      if (purchase.purchaseState !== 'purchased') {
        // Thanh toán đang chờ (vd. trả tiền mặt tại cửa hàng tiện lợi): mở lại nút mua, Pro tự mở khi Google xác nhận.
        useProStore.setState({ busy: null, error: translate('Giao dịch đang chờ thanh toán — Pro sẽ tự mở khi hoàn tất.') });
        return;
      }
      setEntitled(true);
      useProStore.setState({ busy: null, error: null });
      // Lỗi xác nhận không làm mất Pro: lần mở app sau refreshEntitlement() sẽ xác nhận bù.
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
 * Mở màn Pro / bấm Khôi phục: nếu lần kết nối cửa hàng lúc mở app thất bại (offline, Play chưa sẵn sàng)
 * hoặc chưa lấy được giá thì thử lại — không bắt người dùng phải tắt app mở lại.
 */
export async function ensureStoreReady(): Promise<void> {
  // Đang kết nối (lần mở app) → đợi xong rồi mới khôi phục / mua, không chạy trước khi cửa hàng sẵn sàng.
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
      // vẫn chưa có mạng — giữ nguyên
    }
  }
}

/** Mở bảng thanh toán của Apple / Google. Kết quả đến qua purchaseUpdatedListener. */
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

/** "Khôi phục giao dịch" (Apple bắt buộc có): đồng bộ lại các giao dịch đã mua bằng Apple ID / Google. */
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

/** Chỉ bản dev: bật/tắt Pro giả để thử giao diện. */
export function setDevPro(enabled: boolean): void {
  if (!__DEV__) return;
  appStorage.set(DEV_OVERRIDE_KEY, enabled);
  useProStore.setState({ isPro: enabled || appStorage.getBoolean(CACHE_KEY) === true });
}

export async function stopPro(): Promise<void> {
  subs.forEach((s) => s.remove());
  subs = [];
  started = false;
  startPromise = null; // lần startPro() sau phải kết nối lại thật
  await endConnection().catch(() => undefined);
}
