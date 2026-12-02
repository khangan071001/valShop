import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { AndroidShopWidget, readAndroidWidgetProps } from '@/widgets/AndroidShopWidget';

/**
 * Android gọi tác vụ này (kể cả khi app đang tắt) để vẽ widget: lúc thêm widget, đổi kích thước,
 * và định kỳ mỗi 30 phút — để widget tự chuyển sang "Mở app để làm mới" khi đã qua giờ đổi shop.
 */
if (Platform.OS === 'android') {
  registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
    if (widgetAction === 'WIDGET_DELETED') return;
    renderWidget(<AndroidShopWidget props={readAndroidWidgetProps()} height={widgetInfo.height} now={Date.now()} />);
  });
}
