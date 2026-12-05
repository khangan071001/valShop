import { createElement } from 'react';
import { Platform } from 'react-native';

import { CURRENCY, getTierMeta } from '@/constants/currencies';
import { getLang, translate } from '@/i18n';
import type { BattlePassSnapshot } from '@/services/battlePass';
import { getSkinByLevelUuid } from '@/services/assetMapper';
import { formatRiotId, type RiotAccount } from '@/store/useAuthStore';
import type { StorefrontResponse } from '@/types/riot';
import type { BattlePassWidgetProps } from '@/widgets/AndroidBattlePassWidget';
import type { MmrWidgetProps } from '@/widgets/AndroidMmrWidget';
import type { ShopWidgetProps } from '@/widgets/ShopWidget';

const pad = (n: number) => String(n).padStart(2, '0');

function widgetLabels(resetAt = 0): ShopWidgetProps['labels'] {
  // Riot resets the shop exactly on the hour; time remaining + load offset of a few dozen seconds → round to 5 minutes (avoids 06:59).
  const reset = new Date(Math.round(resetAt / 300_000) * 300_000);
  return {
    empty: translate('Mở app để tải shop hôm nay'),
    refresh: translate('Mở app để làm mới'),
    // Android widgets can't count down directly → show the shop reset time (device time).
    reset: resetAt ? translate('Đổi shop {time}', { time: `${pad(reset.getHours())}:${pad(reset.getMinutes())}` }) : '',
  };
}

/** Lazy-load the widget module so the screen/Android doesn't crash if the native module isn't in the build. */
function loadWidget() {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('@/widgets/ShopWidget') as typeof import('@/widgets/ShopWidget')).default;
  } catch {
    return null;
  }
}

/** Android: save data for the widget render task then request an immediate redraw of widgets on the home screen. */
function updateAndroidWidget(props: ShopWidgetProps): void {
  if (Platform.OS !== 'android') return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const lib = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const ui = require('@/widgets/AndroidShopWidget') as typeof import('@/widgets/AndroidShopWidget');
    /* eslint-enable @typescript-eslint/no-require-imports */
    ui.saveAndroidWidgetProps(props);
    lib
      .requestWidgetUpdate({
        widgetName: ui.ANDROID_WIDGET_NAME,
        renderWidget: (info) => createElement(ui.AndroidShopWidget, { props, height: info.height, now: Date.now() }),
      })
      .catch(() => undefined);
  } catch {
    // Build doesn't include the widget module — skip.
  }
}

/** Push the active account's shop for today to the home screen widget (iOS + Android). */
let lastShopWidgetSignature: string | null = null;

export function updateShopWidget(store: StorefrontResponse, account: RiotAccount, fetchedAt = Date.now()): void {
  const prices = new Map(
    store.SkinsPanelLayout.SingleItemStoreOffers.map((o) => [o.OfferID, o.Cost[CURRENCY.VP] ?? 0]),
  );
  const resetAt = fetchedAt + store.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000;
  const props: ShopWidgetProps = {
    account: formatRiotId(account),
    items: store.SkinsPanelLayout.SingleItemOffers.map((id) => {
      const skin = getSkinByLevelUuid(id);
      return {
        name: skin?.displayName ?? translate('Skin mới'),
        price: prices.get(id) ?? 0,
        color: getTierMeta(skin?.contentTierUuid)?.color ?? '#8B978F',
      };
    }),
    resetAt,
    labels: widgetLabels(resetAt),
  };

  // Same content as the last push (one shop fetch triggers several updates, and every screen mount too)
  // → skip: each update re-renders the Android widget bitmap / reloads the iOS timeline.
  // resetAt is compared to the minute (it shifts by a few seconds between fetches).
  const signature = JSON.stringify([props.account, props.items, props.labels, Math.round(resetAt / 60_000)]);
  if (signature === lastShopWidgetSignature) return;
  lastShopWidgetSignature = signature;

  updateAndroidWidget(props);

  const widget = loadWidget();
  if (!widget) return;
  try {
    // 2-entry timeline: the current shop right now, and exactly at reset it switches to
    // "Open the app to load today's shop" (no showing yesterday's shop with an expired countdown).
    if (props.resetAt > Date.now()) {
      widget.updateTimeline([
        { date: new Date(), props },
        { date: new Date(props.resetAt), props: { ...props, items: [], resetAt: 0 } },
      ]);
    } else {
      widget.updateSnapshot(props);
    }
  } catch {
    // Widget not added or extension missing — skip.
  }
}

/** Android: save Rank widget data then immediately redraw existing Rank widgets. */
export function updateRankWidget(props: import('@/widgets/AndroidRankWidget').RankWidgetProps): void {
  if (Platform.OS !== 'android') return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const lib = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const ui = require('@/widgets/AndroidRankWidget') as typeof import('@/widgets/AndroidRankWidget');
    /* eslint-enable @typescript-eslint/no-require-imports */
    ui.saveRankWidgetProps(props);
    lib
      .requestWidgetUpdate({ widgetName: ui.RANK_WIDGET_NAME, renderWidget: () => createElement(ui.AndroidRankWidget, { props }) })
      .catch(() => undefined);
  } catch {
    // Build doesn't include the widget module — skip.
  }
}

/** Android: save MMR (Elo) widget data then immediately redraw existing MMR widgets. */
export function updateMmrWidget(props: MmrWidgetProps): void {
  if (Platform.OS !== 'android') return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const lib = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const ui = require('@/widgets/AndroidMmrWidget') as typeof import('@/widgets/AndroidMmrWidget');
    /* eslint-enable @typescript-eslint/no-require-imports */
    ui.saveMmrWidgetProps(props);
    lib
      .requestWidgetUpdate({ widgetName: ui.MMR_WIDGET_NAME, renderWidget: () => createElement(ui.AndroidMmrWidget, { props }) })
      .catch(() => undefined);
  } catch {
    // Build doesn't include the widget module — skip.
  }
}

/** Build Battle Pass widget data (labels pre-translated to the app language). */
export function buildBattlePassWidgetProps(
  snap: BattlePassSnapshot | null,
  account: string,
  locked: boolean,
): BattlePassWidgetProps {
  return {
    account: snap ? account : '',
    level: snap?.level ?? 0,
    maxLevel: snap?.maxLevel ?? 0,
    remainingXp: snap?.remainingXp ?? 0,
    pendingWeeklyXp: snap?.pendingWeeklyXp ?? 0,
    endsAt: snap?.endsAt ?? null,
    weeklyDone: snap?.weeklyDone ?? 0,
    weeklyTotal: snap?.weeklyTotal ?? 0,
    locked,
    sep: getLang() === 'vi' ? '.' : ',',
    labels: {
      empty: translate('Mở app để tải Battle Pass'),
      locked: translate('Widget Battle Pass có trong gói Pro'),
      level: translate('Cấp {level}/{max}'),
      remaining: translate('XP còn lại'),
      days: translate('{n} ngày'),
      perDay: translate('Cần ~{xp} XP/ngày'),
      done: translate('✓ Đã hoàn thành'),
      ended: translate('Act đã kết thúc'),
      weekly: translate('Nhiệm vụ tuần {done}/{total} · còn +{xp} XP'),
      weeklyDone: translate('✓ Xong nhiệm vụ tuần'),
    },
  };
}

/** Android: save Battle Pass widget data then immediately redraw existing widgets. */
export function updateBattlePassWidget(props: BattlePassWidgetProps): void {
  if (Platform.OS !== 'android') return;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const lib = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const ui = require('@/widgets/AndroidBattlePassWidget') as typeof import('@/widgets/AndroidBattlePassWidget');
    /* eslint-enable @typescript-eslint/no-require-imports */
    ui.saveBattlePassWidgetProps(props);
    lib
      .requestWidgetUpdate({
        widgetName: ui.BP_WIDGET_NAME,
        renderWidget: (info) => createElement(ui.AndroidBattlePassWidget, { props, height: info.height, now: Date.now() }),
      })
      .catch(() => undefined);
  } catch {
    // Build doesn't include the widget module — skip.
  }
}

/** Android: whether any widget named `widgetName` is on the home screen (to avoid unnecessary API calls). */
export async function hasAndroidWidget(widgetName: string): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const lib = require('react-native-android-widget') as typeof import('react-native-android-widget');
    return (await lib.getWidgetInfo(widgetName)).length > 0;
  } catch {
    return false;
  }
}

/** Clear widget contents when all accounts are logged out. */
export function clearShopWidget(): void {
  lastShopWidgetSignature = null;
  const empty: ShopWidgetProps = { account: '', items: [], resetAt: 0, labels: widgetLabels() };
  updateAndroidWidget(empty);
  updateBattlePassWidget(buildBattlePassWidgetProps(null, '', false));
  updateRankWidget({
    account: '',
    tierName: '',
    color: '#ECE8E1',
    icon: null,
    rr: 0,
    lastDelta: null,
    locked: false,
    labels: { empty: translate('Mở app để tải rank'), locked: '', last: '' },
  });
  updateMmrWidget({
    account: '',
    locked: false,
    estimate: null,
    labels: { empty: translate('Mở app để tải MMR (Elo)'), locked: '', notEnough: '', kicker: '' },
  });
  const widget = loadWidget();
  try {
    widget?.updateSnapshot(empty);
  } catch {
    // ignore
  }
}
