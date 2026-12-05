import { Platform } from 'react-native';
import { registerWidgetTaskHandler } from 'react-native-android-widget';

import { AndroidBattlePassWidget, BP_WIDGET_NAME, readBattlePassWidgetProps } from '@/widgets/AndroidBattlePassWidget';
import { AndroidMmrWidget, MMR_WIDGET_NAME, readMmrWidgetProps } from '@/widgets/AndroidMmrWidget';
import { AndroidRankWidget, RANK_WIDGET_NAME, readRankWidgetProps } from '@/widgets/AndroidRankWidget';
import { AndroidShopWidget, readAndroidWidgetProps } from '@/widgets/AndroidShopWidget';

/**
 * Android calls this task (even when the app is closed) to draw the widget: when a widget is added, resized,
 * and periodically every 30 minutes — so the Shop widget switches to "Open the app to refresh" after the shop reset.
 */
if (Platform.OS === 'android') {
  registerWidgetTaskHandler(async ({ widgetInfo, widgetAction, renderWidget }) => {
    if (widgetAction === 'WIDGET_DELETED') return;
    if (widgetInfo.widgetName === RANK_WIDGET_NAME) {
      renderWidget(<AndroidRankWidget props={readRankWidgetProps()} />);
      return;
    }
    if (widgetInfo.widgetName === MMR_WIDGET_NAME) {
      renderWidget(<AndroidMmrWidget props={readMmrWidgetProps()} />);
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
