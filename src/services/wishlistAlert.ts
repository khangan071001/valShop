import * as BackgroundTask from 'expo-background-task';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import { formatNumber, getLang, translate } from '@/i18n';
import { riotEndpoints } from '@/api/riotEndpoints';
import { getBundle, getSkinByLevelUuid, requireIndex, resolveItemDisplay } from '@/services/assetMapper';
import { formatNewsDate, refreshNightMarketNews } from '@/services/riotNews';
import { fetchAndRecordStorefront, shopDateKey, storeShopDate } from '@/services/shopHistory';
import { appStorage, readJSON, writeJSON } from '@/services/storage';
import { formatRiotId, getAccounts, type RiotAccount } from '@/store/useAuthStore';
import { FREE_ACCOUNT_LIMIT, isProNow } from '@/services/pro';
import { getGoalsSnapshot } from '@/store/useGoalStore';
import { getAccessoryWishlistSnapshot } from '@/store/useAccessoryWishlistStore';
import { getShopRulesSnapshot, ruleMatches, type ShopRule } from '@/store/useShopRulesStore';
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
/** Nhắc nhở thông minh: các sự kiện đã nhắc (mỗi sự kiện chỉ nhắc một lần). */
const remindedKey = (puuid: string) => `alerts.reminded.${puuid}`;
const DAY_MS = 86_400_000;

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
  /** Skin trong shop hằng ngày khớp luật báo tùy chỉnh (Pro), không trùng Wishlist. */
  ruled: string[];
  /** Phụ kiện yêu thích (Pro) vừa lên cửa hàng Phụ kiện — tên hiển thị. */
  accessories: string[];
  /** Chợ Đêm vừa mở (chưa báo đợt này): mức giảm cao nhất. */
  nightMarketOpened: { maxDiscount: number } | null;
  /** DataAssetID của các Bundle mới. */
  newBundles: string[];
  /** Nhắc nhở thông minh (tiêu đề + nội dung + màn hình mở khi bấm). */
  reminders: { title: string; body: string; url: string }[];
}

function isEventCheckDue(puuid: string, now: number): boolean {
  const last = Number(appStorage.getString(lastEventCheckKey(puuid)) ?? 0);
  return now - last >= EVENT_CHECK_INTERVAL_MS;
}

/**
 * Chợ Đêm đang mở và đợt này chưa được báo → trả về mức giảm cao nhất. Ghi nhớ để không báo lại.
 * Lần kiểm tra đầu tiên (vừa bật thông báo / vừa lên Pro / tài khoản mới) chỉ ghi nhớ đợt đang mở, KHÔNG báo
 * "Chợ Đêm đã mở!" cho một đợt có thể đã mở từ nhiều ngày trước — giống cách xử lý Bundle mới.
 */
function detectNightMarket(puuid: string, store: StorefrontResponse): AccountAlerts['nightMarketOpened'] {
  const offers = store.BonusStore?.BonusStoreOffers ?? [];
  const stored = appStorage.getString(nightMarketKey(puuid));
  // Lần đầu = chưa từng kiểm tra Chợ Đêm cho tài khoản này (riêng loại thông báo này, không dùng chung mốc với Bundle).
  const firstRun = stored === undefined;
  if (offers.length === 0) {
    // Ghi nhận "đã kiểm tra, chưa có Chợ Đêm" → đợt mở sau sẽ được báo.
    if (firstRun) appStorage.set(nightMarketKey(puuid), '');
    return null;
  }
  const id = offers
    .map((o) => o.BonusOfferID)
    .sort()
    .join(',');
  if (stored === id) return null;
  appStorage.set(nightMarketKey(puuid), id);
  if (firstRun) return null;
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

/**
 * Nhắc nhở thông minh (Pro). Mỗi sự kiện có một mã riêng; đã nhắc thì ghi nhớ để không nhắc lại.
 * - Bundle còn < 24 giờ.
 * - Chợ Đêm còn < 24 giờ mà còn thẻ chưa lật.
 * - Nhiệm vụ tuần chưa xong, còn < 24 giờ trước khi làm mới.
 * - Act còn < 3 ngày (theo lịch mùa giải trên valorant-api).
 */
async function detectReminders(puuid: string, store: StorefrontResponse, now: number) {
  const done = new Set(readJSON<string[]>(appStorage, remindedKey(puuid)) ?? []);
  const out: AccountAlerts['reminders'] = [];
  const once = (id: string, item: AccountAlerts['reminders'][number]) => {
    if (done.has(id)) return;
    done.add(id);
    out.push(item);
  };

  const featured = store.FeaturedBundle;
  for (const b of featured.Bundles?.length ? featured.Bundles : [featured.Bundle]) {
    if (!b || b.DurationRemainingInSeconds <= 0 || b.DurationRemainingInSeconds * 1000 > DAY_MS) continue;
    once(`bundle:${b.ID}`, {
      title: translate('⏳ Bundle sắp rời shop'),
      body: translate('{name} chỉ còn chưa đầy 24 giờ — quyết nhanh kẻo lỡ!', { name: getBundle(b.DataAssetID)?.displayName ?? 'Bundle' }),
      url: '/',
    });
  }

  const bonus = store.BonusStore;
  if (bonus && bonus.BonusStoreRemainingDurationInSeconds * 1000 <= DAY_MS) {
    const saved = readJSON<unknown>(appStorage, 'nightMarket.revealed');
    const revealed = new Set(Array.isArray(saved) ? saved : []);
    const left = bonus.BonusStoreOffers.filter((o) => !revealed.has(o.BonusOfferID)).length;
    if (left > 0) {
      const id = bonus.BonusStoreOffers.map((o) => o.BonusOfferID).sort().join(',');
      once(`nm:${id}`, {
        title: translate('🌙 Chợ Đêm sắp đóng'),
        body: translate('Còn {n} thẻ đang úp — lật nốt trước khi Chợ Đêm đóng (chưa đầy 24 giờ).', { n: left }),
        url: '/night-market',
      });
    }
  }

  try {
    const contracts = await riotEndpoints.getContracts(puuid);
    const refill = contracts.MissionMetadata?.WeeklyRefillTime;
    const refillAt = refill ? Date.parse(refill) : NaN;
    if (Number.isFinite(refillAt) && refillAt > now && refillAt - now <= DAY_MS) {
      const pending = contracts.Missions.filter(
        (m) => !m.Complete && Math.abs(Date.parse(m.ExpirationTime) - refillAt) < DAY_MS,
      ).length;
      if (pending > 0) {
        once(`weekly:${refill}`, {
          title: translate('📋 Nhiệm vụ tuần sắp làm mới'),
          body: translate('Còn {n} nhiệm vụ tuần chưa xong, làm mới trong chưa đầy 24 giờ.', { n: pending }),
          url: '/contracts',
        });
      }
    }
  } catch {
    // Không lấy được nhiệm vụ: bỏ qua nhắc nhở này, không ảnh hưởng các thông báo khác.
  }

  const act = requireIndex()?.seasons.find(
    (s) => s.type === 'EAresSeasonType::Act' && Date.parse(s.startTime) <= now && now < Date.parse(s.endTime),
  );
  if (act) {
    const left = Date.parse(act.endTime) - now;
    if (left <= 3 * DAY_MS) {
      once(`act:${act.uuid}`, {
        title: translate('🏁 Act sắp kết thúc'),
        body: translate('{act} kết thúc sau {n} ngày — tranh thủ leo rank và hoàn thành Battle Pass.', {
          act: act.displayName,
          n: Math.max(1, Math.ceil(left / DAY_MS)),
        }),
        url: '/contracts',
      });
    }
  }

  // Mục tiêu mua skin: ví đã đủ VP cho mục tiêu nào → báo một lần cho mỗi mục tiêu.
  const goals = getGoalsSnapshot();
  if (goals.length > 0) {
    try {
      const wallet = await riotEndpoints.getWallet(puuid);
      for (const goal of goals) {
        if (wallet.VP < goal.price) continue;
        once(`goal:${goal.levelUuid}:${goal.price}`, {
          title: translate('💰 Ví đủ rồi — mua mục tiêu thôi!'),
          body: translate('{name} ({price} VP) — ví của bạn đang có {vp} VP.', {
            name: getSkinByLevelUuid(goal.levelUuid)?.displayName ?? 'Skin',
            price: formatNumber(goal.price),
            vp: formatNumber(wallet.VP),
          }),
          url: '/profile', // mục tiêu nằm ở tab Hồ sơ
        });
      }
    } catch {
      // Không đọc được ví: thử lại ở lần kiểm tra sau.
    }
  }

  writeJSON(appStorage, remindedKey(puuid), [...done].slice(-100));
  return out;
}

interface CheckOptions {
  force: boolean;
  wishlist: Set<string>;
  wishlistOn: boolean;
  nightMarketOn: boolean;
  bundleOn: boolean;
  remindersOn: boolean;
  /** Luật báo shop tùy chỉnh đang áp dụng (rỗng nếu không phải Pro). */
  rules: ShopRule[];
  /** Phụ kiện yêu thích (rỗng nếu không phải Pro). */
  accessories: Set<string>;
}

/** Tải shop của một tài khoản (đồng thời lưu lịch sử) rồi xét từng loại thông báo đang bật. */
async function checkAccount(account: RiotAccount, opts: CheckOptions): Promise<AccountAlerts | null> {
  const now = Date.now();
  const wishlistDue = opts.wishlistOn && (opts.force || isDueToday(account.puuid, new Date(now)));
  const eventsDue =
    (opts.nightMarketOn || opts.bundleOn || opts.remindersOn) && (opts.force || isEventCheckDue(account.puuid, now));
  if (!wishlistDue && !eventsDue) return null;

  const store = await fetchAndRecordStorefront(account.puuid);
  const result: AccountAlerts = {
    account,
    daily: [],
    night: [],
    ruled: [],
    accessories: [],
    nightMarketOpened: null,
    newBundles: [],
    reminders: [],
  };

  if (eventsDue) {
    appStorage.set(lastEventCheckKey(account.puuid), String(now));
    if (opts.nightMarketOn) result.nightMarketOpened = detectNightMarket(account.puuid, store);
    if (opts.bundleOn) result.newBundles = detectNewBundles(account.puuid, store);
    if (opts.remindersOn) result.reminders = await detectReminders(account.puuid, store, now);
  }

  // Riot chưa xoay shop (vẫn là shop hôm qua) → chưa đánh dấu "đã kiểm tra", lần mở app sau sẽ thử lại.
  if (wishlistDue && storeShopDate(store, now) === shopDateKey()) {
    appStorage.set(lastCheckedKey(account.puuid), shopDateKey());
    result.daily = store.SkinsPanelLayout.SingleItemOffers.filter((id) => opts.wishlist.has(id));
    // Chợ Đêm kéo dài ~2 tuần: mỗi thẻ chỉ báo MỘT lần (trừ khi bấm "Kiểm tra ngay").
    const nightKey = `alerts.nightWish.${account.puuid}`;
    const nightSeen = new Set(readJSON<string[]>(appStorage, nightKey) ?? []);
    const nightHits = (store.BonusStore?.BonusStoreOffers ?? []).filter((o) => {
      const id = o.Offer.Rewards[0]?.ItemID;
      return !!id && opts.wishlist.has(id) && !result.daily.includes(id) && (opts.force || !nightSeen.has(o.BonusOfferID));
    });
    result.night = nightHits.map((o) => o.Offer.Rewards[0]!.ItemID);
    if (nightHits.length > 0) {
      nightHits.forEach((o) => nightSeen.add(o.BonusOfferID));
      writeJSON(appStorage, nightKey, [...nightSeen].slice(-60));
    }
    if (opts.rules.length > 0) {
      const owned = readJSON<{ skinLevels: string[] }>(appStorage, `owned:${account.puuid}`);
      const ownedSet = owned ? new Set(owned.skinLevels) : null;
      result.ruled = store.SkinsPanelLayout.SingleItemOffers.filter((id) => {
        if (opts.wishlist.has(id)) return false; // đã báo theo Yêu thích
        const skin = getSkinByLevelUuid(id);
        return !!skin && opts.rules.some((r) => ruleMatches(r, skin, id, ownedSet));
      });
    }
  }
  if (opts.accessories.size > 0 && store.AccessoryStore) {
    result.accessories = detectAccessories(account.puuid, store, opts.accessories);
  }
  return result;
}

/** Phụ kiện yêu thích có trong cửa hàng Phụ kiện đợt này mà chưa báo → tên. Ghi nhớ để mỗi đợt chỉ báo một lần. */
function detectAccessories(puuid: string, store: StorefrontResponse, wanted: Set<string>): string[] {
  const acc = store.AccessoryStore!;
  const key = `alerts.accessories.${puuid}`;
  const seen = new Set(readJSON<string[]>(appStorage, key) ?? []);
  const names: string[] = [];
  for (const o of acc.AccessoryStoreOffers) {
    const reward = o.Offer.Rewards[0];
    if (!reward || !wanted.has(reward.ItemID)) continue;
    const mark = `${acc.StorefrontID}:${reward.ItemID}`;
    if (seen.has(mark)) continue;
    seen.add(mark);
    names.push(resolveItemDisplay(reward.ItemTypeID, reward.ItemID).name);
  }
  if (names.length > 0) writeJSON(appStorage, key, [...seen].slice(-100));
  return names;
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
// Các lần kiểm tra (mở app, quay lại app, tác vụ nền, nút "Kiểm tra ngay") chạy NỐI TIẾP: lần sau thấy dấu
// "đã kiểm tra" của lần trước → không bắn trùng thông báo khi hai lần kiểm tra chồng nhau.
let queue: Promise<unknown> = Promise.resolve();
export function runWishlistCheck(force = false): Promise<CheckResult> {
  const run = queue.catch(() => undefined).then(() => runWishlistCheckOnce(force));
  queue = run;
  return run;
}

async function runWishlistCheckOnce(force: boolean): Promise<CheckResult> {
  // Bản miễn phí: chỉ các tài khoản thêm sớm nhất (hết Pro mà vẫn còn nhiều tài khoản đã lưu).
  const accounts = isProNow()
    ? getAccounts()
    : [...getAccounts()].sort((a, b) => a.addedAt - b.addedAt).slice(0, FREE_ACCOUNT_LIMIT);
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
    remindersOn: settings.smartReminders && isProNow(),
    rules: isProNow() ? getShopRulesSnapshot() : [],
    accessories: new Set(isProNow() ? getAccessoryWishlistSnapshot() : []),
  };
  // Tin Riot công bố Chợ Đêm (đọc trang tin chính thức, tối đa 12 giờ/lần) — không phụ thuộc tài khoản nào.
  const newsSent = !force && opts.nightMarketOn ? await notifyNightMarketNews().catch(() => false) : false;

  const results = await Promise.allSettled(accounts.map((a) => checkAccount(a, opts)));
  const checked = results
    .filter((r): r is PromiseFulfilledResult<AccountAlerts | null> => r.status === 'fulfilled')
    .map((r) => r.value)
    .filter((m): m is AccountAlerts => m !== null);

  if (checked.length === 0) {
    const firstError = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (firstError && results.every((r) => r.status === 'rejected')) throw firstError.reason;
    if (newsSent) return 'notified';
    return results.length > 0 && results.every((r) => r.status === 'fulfilled' && r.value === null) ? 'skipped' : 'no-match';
  }

  const multi = accounts.length > 1;
  const prefix = (account: RiotAccount, title: string) => (multi ? `[${formatRiotId(account)}] ${title}` : title);
  let sent = newsSent;

  for (const m of checked) {
    const ids = [...m.daily, ...m.night];
    if (ids.length > 0) {
      const names = ids.map((id) => getSkinByLevelUuid(id)?.displayName ?? translate('Skin trong Wishlist'));
      const title =
        ids.length > 1
          ? translate('🎯 {n} skin bạn thích đang chờ bạn!', { n: ids.length })
          : translate('🎯 Skin bạn thích đang chờ bạn!');
      await notify(prefix(m.account, title), `${names.join(', ')}${m.night.length > 0 ? translate(' (có trong Chợ Đêm)') : ''}`, {
        url: m.night.length > 0 && m.daily.length === 0 ? '/night-market' : '/',
        puuid: m.account.puuid,
      });
      sent = true;
    }

    if (m.accessories.length > 0) {
      await notify(prefix(m.account, translate('🧸 Phụ kiện bạn thích đang bán!')), m.accessories.join(', '), {
        url: '/accessories',
        puuid: m.account.puuid,
      });
      sent = true;
    }

    if (m.ruled.length > 0) {
      const names = m.ruled.map((id) => getSkinByLevelUuid(id)?.displayName ?? translate('Skin mới'));
      await notify(prefix(m.account, translate('📣 Shop có skin hợp luật báo của bạn')), names.join(', '), {
        url: '/',
        puuid: m.account.puuid,
      });
      sent = true;
    }

    if (m.nightMarketOpened) {
      await notify(
        prefix(m.account, translate('🌙 Chợ Đêm đã mở!')),
        m.nightMarketOpened.maxDiscount > 0
          ? translate('Lật thẻ ngay — giảm đến {p}%, chỉ trong vài ngày.', { p: m.nightMarketOpened.maxDiscount })
          : translate('Lật thẻ ngay để xem skin giảm giá của bạn.'),
        { url: '/night-market', puuid: m.account.puuid },
      );
      sent = true;
    }

    if (m.newBundles.length > 0) {
      const names = m.newBundles.map((id) => getBundle(id)?.displayName ?? 'Bundle');
      await notify(
        prefix(m.account, translate('🎁 Bundle mới lên shop!')),
        translate('{names} vừa lên shop.', { names: names.join(', ') }),
        { url: '/', puuid: m.account.puuid },
      );
      sent = true;
    }

    for (const r of m.reminders) {
      await notify(prefix(m.account, r.title), r.body, { url: r.url, puuid: m.account.puuid });
      sent = true;
    }
  }
  if (!force && notifyMonthlyRecap()) sent = true;
  return sent ? 'notified' : 'no-match';
}

const NEWS_NOTIFIED_KEY = 'alerts.nightMarketNews';
const NEWS_EVE_KEY = 'alerts.nightMarketEve';


/**
 * Riot đăng bài công bố Chợ Đêm → báo một lần cho mỗi bài (chỉ bài trong 7 ngày gần đây, tránh báo bài cũ khi vừa bật).
 * Bài có ngày mở → nhắc thêm một lần khi còn dưới 24 giờ.
 */
async function notifyNightMarketNews(): Promise<boolean> {
  const now = Date.now();
  const a = await refreshNightMarketNews(now);
  if (!a) return false;
  const id = a.url ?? a.title;
  let sent = false;
  if (appStorage.getString(NEWS_NOTIFIED_KEY) !== id) {
    appStorage.set(NEWS_NOTIFIED_KEY, id);
    if (now - a.publishedAt <= 7 * DAY_MS) {
      await notify(
        translate('📰 Riot vừa công bố Chợ Đêm'),
        a.startsAt
          ? a.endsAt
            ? translate('Dự kiến mở {start} – {end}. Chạm để xem.', { start: formatNewsDate(a.startsAt, getLang()), end: formatNewsDate(a.endsAt, getLang()) })
            : translate('Dự kiến mở {start}. Chạm để xem.', { start: formatNewsDate(a.startsAt, getLang()) })
          : a.title,
        { url: '/night-market' },
      );
      sent = true;
    }
  }
  if (a.startsAt && now < a.startsAt && a.startsAt - now <= DAY_MS && appStorage.getString(NEWS_EVE_KEY) !== id) {
    appStorage.set(NEWS_EVE_KEY, id);
    await notify(
      translate('🌙 Chợ Đêm sắp mở'),
      translate('Theo thông báo của Riot, Chợ Đêm mở ngày {start} — chuẩn bị VP nhé!', { start: formatNewsDate(a.startsAt, getLang()) }),
      { url: '/night-market' },
    );
    sent = true;
  }
  return sent;
}

/**
 * Đầu tháng: báo "Tổng kết tháng trước đã sẵn sàng" — mỗi tháng một lần, chỉ khi tháng trước
 * người dùng có mở app (có dữ liệu để tổng kết).
 */
function notifyMonthlyRecap(now = new Date()): boolean {
  // Tính theo tháng UTC — cùng mốc với ngày shop / streak.days (shop Riot đổi lúc 00:00 UTC).
  const prev = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const prevKey = `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, '0')}`;
  if (appStorage.getString('recap.notified') === prevKey) return false;
  const opened = readJSON<string[]>(appStorage, 'streak.days') ?? [];
  if (!opened.some((d) => d.startsWith(prevKey))) return false;
  appStorage.set('recap.notified', prevKey);
  void notify(
    translate('📅 Tổng kết tháng {m} đã sẵn sàng', { m: `${prev.getUTCMonth() + 1}/${prev.getUTCFullYear()}` }),
    translate('Xem bạn đã gặp bao nhiêu skin, skin đắt nhất và phong độ trận đấu tháng qua.'),
    { url: '/recap' },
  );
  return true;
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
