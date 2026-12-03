import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { AndroidBattlePassWidget, BP_WIDGET_NAME, readBattlePassWidgetProps } from '@/widgets/AndroidBattlePassWidget';
import { AndroidRankWidget, RANK_WIDGET_NAME, readRankWidgetProps } from '@/widgets/AndroidRankWidget';
import { AndroidShopWidget, readAndroidWidgetProps } from '@/widgets/AndroidShopWidget';

/**
 * Android gọi tác vụ này (kể cả khi app đang tắt) để vẽ widget: lúc thêm widget, đổi kích thước,
 * và định kỳ mỗi 30 phút — để widget Shop tự chuyển sang "Mở app để làm mới" khi đã qua giờ đổi shop.
 */
if (Platform.OS === 'android') {
  registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
    if (widgetAction === 'WIDGET_DELETED') return;
    if (widgetInfo.widgetName === RANK_WIDGET_NAME) {
      renderWidget(<AndroidRankWidget props={readRankWidgetProps()} />);
      return;
    }
    if (widgetInfo.widgetName === BP_WIDGET_NAME) {
      renderWidget(
        <AndroidBattlePassWidget props={readBattlePassWidgetProps()} height={widgetInfo.height} now={Date.now()} />,
      );
      return;
    }
    renderWidget(<AndroidShopWidget props={readAndroidWidgetProps()} height={widgetInfo.height} now={Date.now()} />);
  });
}
