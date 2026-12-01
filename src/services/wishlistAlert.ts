import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { translate } from '@/i18n';
import { getSkinByLevelUuid } from '@/services/assetMapper';
import { fetchAndRecordStorefront, shopDateKey, storeShopDate } from '@/services/shopHistory';
import { appStorage } from '@/services/storage';
import { formatRiotId, getAccounts, type RiotAccount } from '@/store/useAuthStore';
import { useWishlistStore } from '@/store/useWishlistStore';

export const WISHLIST_TASK = 'valo-wishlist-check';
const LAST_CHECKED_KEY = 'wishlistAlert.lastCheckedDate';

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

interface AccountMatches {
  account: RiotAccount;
  daily: string[];
  night: string[];
}

/** Tải shop của một tài khoản (đồng thời lưu lịch sử) và tìm skin trùng Wishlist. */
async function checkAccount(account: RiotAccount, wishlist: Set<string>): Promise<AccountMatches> {
  const store = await fetchAndRecordStorefront(account.puuid);
  // Riot chưa xoay shop (vẫn là shop hôm qua) → chưa đánh dấu "đã kiểm tra", lần mở app sau sẽ thử lại.
  if (storeShopDate(store, Date.now()) !== shopDateKey()) return { account, daily: [], night: [] };
  appStorage.set(lastCheckedKey(account.puuid), shopDateKey());

  const daily = store.SkinsPanelLayout.SingleItemOffers.filter((id) => wishlist.has(id));
  const night = (store.BonusStore?.BonusStoreOffers ?? [])
    .map((o) => o.Offer.Rewards[0]?.ItemID)
    .filter((id): id is string => !!id && wishlist.has(id) && !daily.includes(id));
  return { account, daily, night };
}

/**
 * So shop hôm nay của MỌI tài khoản với Wishlist; nếu trùng thì bắn thông báo cục bộ.
 * Mỗi tài khoản chỉ được kiểm tra một lần mỗi ngày. `force` bỏ qua giới hạn đó (nút "Kiểm tra ngay").
 */
export async function runWishlistCheck(force = false): Promise<CheckResult> {
  const accounts = getAccounts();
  const { notificationsEnabled, skinLevelUuids } = useWishlistStore.getState();
  if (accounts.length === 0 || (!force && !notificationsEnabled)) return 'skipped';

  const now = new Date();
  const due = force ? accounts : accounts.filter((a) => isDueToday(a.puuid, now));
  if (due.length === 0) return 'skipped';

  const wishlist = new Set(skinLevelUuids);
  const results = await Promise.allSettled(due.map((a) => checkAccount(a, wishlist)));
  const matched = results
    .filter((r): r is PromiseFulfilledResult<AccountMatches> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((m) => m.daily.length + m.night.length > 0);

  if (matched.length === 0) {
    const firstError = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstError && results.every((r) => r.status === 'rejected')) throw firstError.reason;
    return 'no-match';
  }

  const multi = accounts.length > 1;
  for (const m of matched) {
    const ids = [...m.daily, ...m.night];
    const names = ids.map((id) => getSkinByLevelUuid(id)?.displayName ?? translate('Skin trong Wishlist'));
    const title =
      ids.length > 1
        ? translate('{n} skin bạn thích đang được bán!', { n: ids.length })
        : translate('Skin bạn thích đang được bán!');
    await Notifications.scheduleNotificationAsync({
      content: {
        title: multi ? `[${formatRiotId(m.account)}] ${title}` : title,
        body: `${names.join(', ')}${m.night.length > 0 ? translate(' (có trong Chợ Đêm)') : ''}`,
        data: {
          url: m.night.length > 0 && m.daily.length === 0 ? '/night-market' : '/',
          puuid: m.account.puuid,
        },
      },
      trigger: null,
    });
  }
  return 'notified';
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
  const { notificationsEnabled } = useWishlistStore.getState();
  const shouldRun = getAccounts().length > 0 && notificationsEnabled;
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
