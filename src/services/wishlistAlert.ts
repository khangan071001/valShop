import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { translate } from '@/i18n';
import { getBundle, getSkinByLevelUuid } from '@/services/assetMapper';
import { fetchAndRecordStorefront, shopDateKey, storeShopDate } from '@/services/shopHistory';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { formatRiotId, getAccounts, type RiotAccount } from '@/store/useAuthStore';
import { isProNow } from '@/services/pro';
import { anyShopAlertEnabled, useWishlistStore } from '@/store/useWishlistStore';
import type { StorefrontResponse } from '@/types/riot';

export const WISHLIST_TASK = 'valo-wishlist-check';
const LAST_CHECKED_KEY = 'wishlistAlert.lastCheckedDate';
/** Chợ Đêm / Bundle đổi vào giờ bất kỳ (không theo 07:00) → kiểm tra tối đa mỗi 3 giờ. */
const EVENT_CHECK_INTERVAL_MS = 3 * 60 * 60 * 1000;
const lastEventCheckKey = (puuid: string) => `alerts.lastEventCheck.${puuid}`;
/** Định danh đợt Chợ Đêm đã báo (danh sách BonusOfferID). */
const nightMarketKey = (puuid: string) => `alerts.nightMarket.${puuid}`;
/** Các Bundle đã thấy (DataAssetID). */
const seenBundlesKey = (puuid: string) => `alerts.bundles.${puuid}`;

/** Shop đổi lúc 00:00 UTC (07:00 VN). Chờ thêm 5 phút → kiểm tra từ 07:05 giờ Việt Nam. */
const CHECK_AFTER_UTC_MINUTES = 5;

export type CheckResult = 'notified' | 'no-match' | 'skipped';

/** Hiển thị banner cả khi app đang mở. Gọi một lần ở root layout. */
export function configureNotificationHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

const lastCheckedKey = (puuid: string) => `${LAST_CHECKED_KEY}.${puuid}`;

function isDueToday(puuid: string, now: Date): boolean {
  const minutesUtc = now.getUTCHours() * 60 + now.getUTCMinutes();
  return minutesUtc >= CHECK_AFTER_UTC_MINUTES && appStorage.getString(lastCheckedKey(puuid)) !== shopDateKey(now.getTime());
}

interface AccountAlerts {
  account: RiotAccount;
  daily: string[];
  night: string[];
  /** Chợ Đêm vừa mở (chưa báo đợt này): mức giảm cao nhất. */
  nightMarketOpened: { maxDiscount: number } | null;
  /** DataAssetID của các Bundle mới. */
  newBundles: string[];
}

function isEventCheckDue(puuid: string, now: number): boolean {
  const last = Number(appStorage.getString(lastEventCheckKey(puuid)) ?? 0);
  return now - last >= EVENT_CHECK_INTERVAL_MS;
}

/** Chợ Đêm đang mở và đợt này chưa được báo → trả về mức giảm cao nhất. Ghi nhớ để không báo lại. */
function detectNightMarket(puuid: string, store: StorefrontResponse): AccountAlerts['nightMarketOpened'] {
  const offers = store.BonusStore?.BonusStoreOffers ?? [];
  if (offers.length === 0) return null;
  const id = offers
    .map((o) => o.BonusOfferID)
    .sort()
    .join(',');
  if (appStorage.getString(nightMarketKey(puuid)) === id) return null;
  appStorage.set(nightMarketKey(puuid), id);
  return { maxDiscount: Math.max(0, ...offers.map((o) => o.DiscountPercent)) };
}

/**
 * Bundle chưa từng thấy. Lần đầu bật (chưa có dữ liệu) chỉ ghi nhớ bundle hiện tại, không báo,
 * để không bắn thông báo về gói đã bán từ trước.
 */
function detectNewBundles(puuid: string, store: StorefrontResponse): string[] {
  const featured = store.FeaturedBundle;
  const current = (featured.Bundles?.length ? featured.Bundles : [featured.Bundle])
    .map((b) => b?.DataAssetID)
    .filter((id): id is string => !!id);
  const seen = readJSON<string[]>(appStorage, seenBundlesKey(puuid));
  writeJSON(appStorage, seenBundlesKey(puuid), Array.from(new Set([...(seen ?? []), ...current])).slice(-50));
  if (!seen) return [];
  return current.filter((id) => !seen.includes(id));
}

interface CheckOptions {
  force: boolean;
  wishlist: Set<string>;
  wishlistOn: boolean;
  nightMarketOn: boolean;
  bundleOn: boolean;
}

/** Tải shop của một tài khoản (đồng thời lưu lịch sử) rồi xét từng loại thông báo đang bật. */
async function checkAccount(account: RiotAccount, opts: CheckOptions): Promise<AccountAlerts | null> {
  const now = Date.now();
  const wishlistDue = opts.wishlistOn && (opts.force || isDueToday(account.puuid, new Date(now)));
  const eventsDue = (opts.nightMarketOn || opts.bundleOn) && (opts.force || isEventCheckDue(account.puuid, now));
  if (!wishlistDue && !eventsDue) return null;

  const store = await fetchAndRecordStorefront(account.puuid);
  const result: AccountAlerts = { account, daily: [], night: [], nightMarketOpened: null, newBundles: [] };

  if (eventsDue) {
    appStorage.set(lastEventCheckKey(account.puuid), String(now));
    if (opts.nightMarketOn) result.nightMarketOpened = detectNightMarket(account.puuid, store);
    if (opts.bundleOn) result.newBundles = detectNewBundles(account.puuid, store);
  }

  // Riot chưa xoay shop (vẫn là shop hôm qua) → chưa đánh dấu "đã kiểm tra", lần mở app sau sẽ thử lại.
  if (wishlistDue && storeShopDate(store, now) === shopDateKey()) {
    appStorage.set(lastCheckedKey(account.puuid), shopDateKey());
    result.daily = store.SkinsPanelLayout.SingleItemOffers.filter((id) => opts.wishlist.has(id));
    result.night = (store.BonusStore?.BonusStoreOffers ?? [])
      .map((o) => o.Offer.Rewards[0]?.ItemID)
      .filter((id): id is string => !!id && opts.wishlist.has(id) && !result.daily.includes(id));
  }
  return result;
}

async function notify(title: string, body: string, data: Record<string, string>) {
  await Notifications.scheduleNotificationAsync({ content: { title, body, data }, trigger: null });
}

/**
 * Kiểm tra shop của MỌI tài khoản và bắn thông báo cục bộ theo cài đặt:
 * - Skin trong Wishlist (mỗi tài khoản một lần/ngày, sau 07:05 VN).
 * - Chợ Đêm vừa mở (mỗi đợt một lần).
 * - Bundle mới.
 * `force` bỏ qua giới hạn thời gian (nút "Kiểm tra ngay").
 */
export async function runWishlistCheck(force = false): Promise<CheckResult> {
  const accounts = getAccounts();
  const settings = useWishlistStore.getState();
  if (accounts.length === 0 || (!force && !anyShopAlertEnabled(settings))) return 'skipped';

  const opts: CheckOptions = {
    force,
    wishlist: new Set(settings.skinLevelUuids),
    // "Kiểm tra ngay" luôn so Wishlist kể cả khi đang tắt thông báo Wishlist.
    wishlistOn: force || settings.notificationsEnabled,
    // Thông báo Chợ Đêm / Bundle mới là tính năng Pro.
    nightMarketOn: settings.nightMarketAlert && isProNow(),
    bundleOn: settings.bundleAlert && isProNow(),
  };
  const results = await Promise.allSettled(accounts.map((a) => checkAccount(a, opts)));
  const checked = results
    .filter((r): r is PromiseFulfilledResult<AccountAlerts | null> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((m): m is AccountAlerts => m !== null);

  if (checked.length === 0) {
    const firstError = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstError && results.every((r) => r.status === 'rejected')) throw firstError.reason;
    return results.length > 0 && results.every((r) => r.status === 'fulfilled' && r.value === null) ? 'skipped' : 'no-match';
  }

  const multi = accounts.length > 1;
  const prefix = (account: RiotAccount, title: string) => (multi ? `[${formatRiotId(account)}] ${title}` : title);
  let sent = false;

  for (const m of checked) {
    const ids = [...m.daily, ...m.night];
    if (ids.length > 0) {
      const names = ids.map((id) => getSkinByLevelUuid(id)?.displayName ?? translate('Skin trong Wishlist'));
      const title =
        ids.length > 1
          ? translate('{n} skin bạn thích đang được bán!', { n: ids.length })
          : translate('Skin bạn thích đang được bán!');
      await notify(prefix(m.account, title), `${names.join(', ')}${m.night.length > 0 ? translate(' (có trong Chợ Đêm)') : ''}`, {
        url: m.night.length > 0 && m.daily.length === 0 ? '/night-market' : '/',
        puuid: m.account.puuid,
      });
      sent = true;
    }

    if (m.nightMarketOpened) {
      await notify(
        prefix(m.account, translate('Chợ Đêm đã mở!')),
        m.nightMarketOpened.maxDiscount > 0
          ? translate('Lật thẻ ngay, giảm đến {p}%.', { p: m.nightMarketOpened.maxDiscount })
          : translate('Lật thẻ ngay để xem skin giảm giá của bạn.'),
        { url: '/night-market', puuid: m.account.puuid },
      );
      sent = true;
    }

    if (m.newBundles.length > 0) {
      const names = m.newBundles.map((id) => getBundle(id)?.displayName ?? 'Bundle');
      await notify(
        prefix(m.account, translate('Có Bundle mới!')),
        translate('{names} vừa lên shop.', { names: names.join(', ') }),
        { url: '/', puuid: m.account.puuid },
      );
      sent = true;
    }
  }
  return sent ? 'notified' : 'no-match';
}

// Phải định nghĩa ở phạm vi module để iOS gọi được khi app bị đánh thức ở nền.
TaskManager.defineTask(WISHLIST_TASK, async () => {
  try {
    await runWishlistCheck();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const next = await Notifications.requestPermissionsAsync();
  return next.granted;
}

/** Đăng ký / hủy tác vụ nền theo cài đặt hiện tại. */
export async function syncBackgroundTask(): Promise<void> {
  const shouldRun = getAccounts().length > 0 && anyShopAlertEnabled(useWishlistStore.getState());
  const registered = await TaskManager.isTaskRegisteredAsync(WISHLIST_TASK);

  if (shouldRun && !registered) {
    // iOS tự quyết định thời điểm chạy thực tế; 60 phút chỉ là khoảng cách tối thiểu.
    await BackgroundTask.registerTaskAsync(WISHLIST_TASK, { minimumInterval: 60 });
  } else if (!shouldRun && registered) {
    await BackgroundTask.unregisterTaskAsync(WISHLIST_TASK);
  }
}

export async function isBackgroundTaskAvailable(): Promise<boolean> {
  return (await BackgroundTask.getStatusAsync()) === BackgroundTask.BackgroundTaskStatus.Available;
}
