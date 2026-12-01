import { Platform } from 'react-native';

import { CURRENCY, getTierMeta } from '@/constants/currencies';
import { translate } from '@/i18n';
import { getSkinByLevelUuid } from '@/services/assetMapper';
import { formatRiotId, type RiotAccount } from '@/store/useAuthStore';
import type { StorefrontResponse } from '@/types/riot';
import type { ShopWidgetProps } from '@/widgets/ShopWidget';

function widgetLabels(): ShopWidgetProps['labels'] {
  return { empty: translate('Mở app để tải shop hôm nay'), refresh: translate('Mở app để làm mới') };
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

/** Đẩy shop hôm nay của tài khoản đang dùng lên widget màn hình chính. */
export function updateShopWidget(store: StorefrontResponse, account: RiotAccount, fetchedAt = Date.now()): void {
  const widget = loadWidget();
  if (!widget) return;

  const prices = new Map(
    store.SkinsPanelLayout.SingleItemStoreOffers.map((o) => [o.OfferID, o.Cost[CURRENCY.VP] ?? 0]),
  );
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
    resetAt: fetchedAt + store.SkinsPanelLayout.SingleItemOffersRemainingDurationInSeconds * 1000,
    labels: widgetLabels(),
  };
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

/** Xóa nội dung widget khi đăng xuất hết tài khoản. */
export function clearShopWidget(): void {
  const widget = loadWidget();
  try {
    widget?.updateSnapshot({ account: '', items: [], resetAt: 0, labels: widgetLabels() });
  } catch {
    // bỏ qua
  }
}
