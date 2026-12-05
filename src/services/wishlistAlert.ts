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
/** Night Market / Bundles change at any time (not tied to 07:00) → check at most every 3 hours. */
const EVENT_CHECK_INTERVAL_MS = 3 * 60 * 60 * 1000;
const lastEventCheckKey = (puuid: string) => `alerts.lastEventCheck.${puuid}`;
/** Identifier of the Night Market run already notified (list of BonusOfferIDs). */
const nightMarketKey = (puuid: string) => `alerts.nightMarket.${puuid}`;
/** Bundles already seen (DataAssetID). */
const seenBundlesKey = (puuid: string) => `alerts.bundles.${puuid}`;
/** Smart reminders: events already reminded about (each event is reminded only once). */
const remindedKey = (puuid: string) => `alerts.reminded.${puuid}`;
const DAY_MS = 86_400_000;

/** The shop resets at 00:00 UTC (07:00 VN). Wait 5 more minutes → check from 07:05 Vietnam time. */
const CHECK_AFTER_UTC_MINUTES = 5;

export type CheckResult = 'notified' | 'no-match' | 'skipped';

/** Show the banner even while the app is open. Call once in the root layout. */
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
  /** Skins in the daily shop matching custom alert rules (Pro), excluding Wishlist duplicates. */
  ruled: string[];
  /** Favorite accessories (Pro) that just appeared in the Accessory store — display names. */
  accessories: string[];
  /** Night Market just opened (not yet notified for this run): highest discount. */
  nightMarketOpened: { maxDiscount: number } | null;
  /** DataAssetIDs of new Bundles. */
  newBundles: string[];
  /** Smart reminders (title + body + screen opened on tap). */
  reminders: { title: string; body: string; url: string }[];
}

function isEventCheckDue(puuid: string, now: number): boolean {
  const last = Number(appStorage.getString(lastEventCheckKey(puuid)) ?? 0);
  return now - last >= EVENT_CHECK_INTERVAL_MS;
}

/**
 * Night Market is open and this run has not been notified → return the highest discount. Remember it so we don't notify again.
 * The first check (notifications just enabled / just upgraded to Pro / new account) only remembers the open run, and does NOT send
 * "Night Market is open!" for a run that may have opened days ago — same handling as new Bundles.
 */
function detectNightMarket(puuid: string, store: StorefrontResponse): AccountAlerts['nightMarketOpened'] {
  const offers = store.BonusStore?.BonusStoreOffers ?? [];
  const stored = appStorage.getString(nightMarketKey(puuid));
  // First time = Night Market has never been checked for this account (specific to this notification type, not sharing the Bundle marker).
  const firstRun = stored === undefined;
  if (offers.length === 0) {
    // Record "checked, no Night Market" → the next run that opens will be notified.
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
 * Bundles never seen before. On first enable (no data yet) only remember the current bundles without notifying,
 * so we don't fire notifications about bundles that were already on sale.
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
 * Smart reminders (Pro). Each event has its own key; once reminded it is remembered so it isn't repeated.
 * - Bundle has < 24 hours left.
 * - Night Market has < 24 hours left and there are still unflipped cards.
 * - Weekly missions unfinished, < 24 hours before they reset.
 * - Act has < 3 days left (based on the season schedule from valorant-api).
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
    // Couldn't fetch missions: skip this reminder, other notifications are unaffected.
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

  // Skin purchase goals: wallet has enough VP for a goal → notify once per goal.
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
          url: '/profile', // goals live in the Profile tab
        });
      }
    } catch {
      // Couldn't read the wallet: retry on the next check.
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
  /** Custom shop alert rules in effect (empty if not Pro). */
  rules: ShopRule[];
  /** Favorite accessories (empty if not Pro). */
  accessories: Set<string>;
}

/** Load an account's shop (also saving history) then evaluate each enabled notification type. */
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

  // Riot hasn't rotated the shop yet (still yesterday's) → don't mark as "checked", the next app open will retry.
  if (wishlistDue && storeShopDate(store, now) === shopDateKey()) {
    appStorage.set(lastCheckedKey(account.puuid), shopDateKey());
    result.daily = store.SkinsPanelLayout.SingleItemOffers.filter((id) => opts.wishlist.has(id));
    // Night Market lasts ~2 weeks: each card is notified only ONCE (unless "Check now" is tapped).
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
        if (opts.wishlist.has(id)) return false; // already notified via Wishlist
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

/** Favorite accessories in this Accessory store rotation that haven't been notified → names. Remembered so each rotation notifies only once. */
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
 * Check the shop of EVERY account and fire local notifications according to settings:
 * - Skins in the Wishlist (once per account per day, after 07:05 VN).
 * - Night Market just opened (once per run).
 * - New Bundles.
 * `force` skips the time limits (the "Check now" button).
 */
// Checks (app open, app resume, background task, "Check now" button) run SEQUENTIALLY: the later one sees the
// "checked" marker of the previous one → no duplicate notifications when two checks overlap.
let queue: Promise<unknown> = Promise.resolve();
export function runWishlistCheck(force = false): Promise<CheckResult> {
  const run = queue.catch(() => undefined).then(() => runWishlistCheckOnce(force));
  queue = run;
  return run;
}

async function runWishlistCheckOnce(force: boolean): Promise<CheckResult> {
  // Free tier: only the earliest-added accounts (Pro expired while many accounts are still saved).
  const accounts = isProNow()
    ? getAccounts()
    : [...getAccounts()].sort((a, b) => a.addedAt - b.addedAt).slice(0, FREE_ACCOUNT_LIMIT);
  const settings = useWishlistStore.getState();
  if (accounts.length === 0 || (!force && !anyShopAlertEnabled(settings))) return 'skipped';

  const opts: CheckOptions = {
    force,
    wishlist: new Set(settings.skinLevelUuids),
    // "Check now" always compares against the Wishlist even when Wishlist notifications are off.
    wishlistOn: force || settings.notificationsEnabled,
    // Night Market / new Bundle notifications are Pro features.
    nightMarketOn: settings.nightMarketAlert && isProNow(),
    bundleOn: settings.bundleAlert && isProNow(),
    remindersOn: settings.smartReminders && isProNow(),
    rules: isProNow() ? getShopRulesSnapshot() : [],
    accessories: new Set(isProNow() ? getAccessoryWishlistSnapshot() : []),
  };
  // Riot's Night Market announcements (reads the official news page, at most once every 12 hours) — independent of any account.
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
 * Riot posts a Night Market announcement → notify once per post (only posts from the last 7 days, to avoid old posts right after enabling).
 * Posts with an opening date → one extra reminder when less than 24 hours remain.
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
 * Start of the month: notify "Last month's recap is ready" — once a month, only if the user
 * opened the app last month (there is data to recap).
 */
function notifyMonthlyRecap(now = new Date()): boolean {
  // Based on UTC months — same reference as shop days / streak.days (Riot's shop resets at 00:00 UTC).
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

// Must be defined at module scope so iOS can call it when the app is woken in the background.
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

/** Register / unregister the background task according to current settings. */
export async function syncBackgroundTask(): Promise<void> {
  const shouldRun = getAccounts().length > 0 && anyShopAlertEnabled(useWishlistStore.getState());
  const registered = await TaskManager.isTaskRegisteredAsync(WISHLIST_TASK);

  if (shouldRun && !registered) {
    // iOS decides the actual run time itself; 60 minutes is only the minimum interval.
    await BackgroundTask.registerTaskAsync(WISHLIST_TASK, { minimumInterval: 60 });
  } else if (!shouldRun && registered) {
    await BackgroundTask.unregisterTaskAsync(WISHLIST_TASK);
  }
}

export async function isBackgroundTaskAvailable(): Promise<boolean> {
  return (await BackgroundTask.getStatusAsync()) === BackgroundTask.BackgroundTaskStatus.Available;
}
