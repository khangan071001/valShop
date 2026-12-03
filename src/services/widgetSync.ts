import { createElement } from 'react';
import { Platform } from 'react-native';

import { CURRENCY, getTierMeta } from '@/constants/currencies';
import { getLang, translate } from '@/i18n';
import type { BattlePassSnapshot } from '@/services/battlePass';
import { getSkinByLevelUuid } from '@/services/assetMapper';
import { formatRiotId, type RiotAccount } from '@/store/useAuthStore';
import type { StorefrontResponse } from '@/types/riot';
import type { BattlePassWidgetProps } from '@/widgets/AndroidBattlePassWidget';
import type { ShopWidgetProps } from '@/widgets/ShopWidget';

const pad = (n: number) => String(n).padStart(2, '0');

function widgetLabels(resetAt = 0): ShopWidgetProps['labels'] {
  // Riot đổi shop đúng giờ chẵn; thời gian còn lại + lúc tải lệch vài chục giây → làm tròn 5 phút (tránh 06:59).
  const reset = new Date(Math.round(resetAt / 300_000) * 300_000);
  return {
    empty: translate('Mở app để tải shop hôm nay'),
    refresh: translate('Mở app để làm mới'),
    // Widget Android không đếm ngược trực tiếp được → hiện giờ đổi shop (giờ máy).
    reset: resetAt ? translate('Đổi shop {time}', { time: `${pad(reset.getHours())}:${pad(reset.getMinutes())}` }) : '',
  };
}

/** Nạp widget lười để màn hình/Android không lỗi nếu module native chưa có trong bản build. */
function loadWidget() {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return (require('@/widgets/ShopWidget') as typeof import('@/widgets/ShopWidget')).default;
  } catch {
    return null;
  }
}

/** Android: lưu dữ liệu cho tác vụ vẽ widget rồi yêu cầu vẽ lại ngay các widget đang có trên màn hình chính. */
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
    // Bản build chưa có module widget — bỏ qua.
  }
}

/** Đẩy shop hôm nay của tài khoản đang dùng lên widget màn hình chính (iOS + Android). */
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

  updateAndroidWidget(props);

  const widget = loadWidget();
  if (!widget) return;
  try {
    // Timeline 2 mốc: shop hiện tại ngay bây giờ, và đúng giờ reset thì tự chuyển sang
    // "Mở app để tải shop hôm nay" (không hiện shop hôm qua với đồng hồ đếm ngược đã quá giờ).
    if (props.resetAt > Date.now()) {
      widget.updateTimeline([
        { date: new Date(), props },
        { date: new Date(props.resetAt), props: { ...props, items: [], resetAt: 0 } },
      ]);
    } else {
      widget.updateSnapshot(props);
    }
  } catch {
    // Widget chưa được thêm hoặc extension chưa có — bỏ qua.
  }
}

/** Android: lưu dữ liệu widget Rank rồi vẽ lại ngay các widget Rank đang có. */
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
    // Bản build chưa có module widget — bỏ qua.
  }
}

/** Dựng dữ liệu widget Battle Pass (nhãn dịch sẵn theo ngôn ngữ app). */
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

/** Android: lưu dữ liệu widget Battle Pass rồi vẽ lại ngay các widget đang có. */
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
    // Bản build chưa có module widget — bỏ qua.
  }
}

/** Android: có widget Battle Pass nào đang nằm trên màn hình chính không (để khỏi gọi API thừa). */
export async function hasBattlePassWidget(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    /* eslint-disable @typescript-eslint/no-require-imports */
    const lib = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const ui = require('@/widgets/AndroidBattlePassWidget') as typeof import('@/widgets/AndroidBattlePassWidget');
    /* eslint-enable @typescript-eslint/no-require-imports */
    return (await lib.getWidgetInfo(ui.BP_WIDGET_NAME)).length > 0;
  } catch {
    return false;
  }
}

/** Xóa nội dung các widget khi đăng xuất hết tài khoản. */
export function clearShopWidget(): void {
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
  const widget = loadWidget();
  try {
    widget?.updateSnapshot(empty);
  } catch {
    // bỏ qua
  }
}
