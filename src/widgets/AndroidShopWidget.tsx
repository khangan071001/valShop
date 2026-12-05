// The widget is built as a description tree (not real React components) → disable React Compiler for this file.
'use no memo';

import { createMMKV } from 'react-native-mmkv';
import { FlexWidget, TextWidget, type FlexWidgetStyle } from 'react-native-android-widget';

import type { ShopWidgetProps } from '@/widgets/ShopWidget';

/**
 * "Today's shop" widget for Android (react-native-android-widget).
 * The widget is drawn by a headless background task → only reads data the app has already saved, no network calls.
 * Separate, unencrypted store: only holds skin names, prices, Riot ID (like the iOS widget in the App Group).
 */
export const ANDROID_WIDGET_NAME = 'ShopWidget';

const store = createMMKV({ id: 'valo-widget' });
const KEY = 'shop';

const BG = '#0F1923' as const;
const ACCENT = '#FF4655' as const;
const MUTED = '#8B978F' as const;
const TEXT = '#ECE8E1' as const;

export function saveAndroidWidgetProps(props: ShopWidgetProps): void {
  store.set(KEY, JSON.stringify(props));
}

export function readAndroidWidgetProps(): ShopWidgetProps | null {
  const raw = store.getString(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as ShopWidgetProps;
  } catch {
    return null;
  }
}

function Header({ right }: { right: string }) {
  return (
    <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center' }}>
      <TextWidget text="VALO SHOP" style={{ color: ACCENT, fontSize: 12, fontWeight: '900' }} />
      <FlexWidget style={{ flex: 1 }} />
      <TextWidget text={right} style={{ color: MUTED, fontSize: 11 }} />
    </FlexWidget>
  );
}

/** Widget content. `height` (dp) decides whether to show the Riot ID. */
export function AndroidShopWidget({ props, height, now }: { props: ShopWidgetProps | null; height: number; now: number }) {
  const root: FlexWidgetStyle = {
    height: 'match_parent',
    width: 'match_parent',
    backgroundColor: BG,
    borderRadius: 16,
    padding: 12,
    flexDirection: 'column',
    flexGap: 6,
  };

  const empty = !props || !props.account || props.items.length === 0;
  const expired = !empty && props.resetAt <= now;
  if (empty || expired) {
    return (
      <FlexWidget style={root} clickAction="OPEN_APP">
        <Header right="" />
        <TextWidget
          text={(expired ? props?.labels.refresh : props?.labels.empty) ?? 'Mở app để tải shop hôm nay'}
          style={{ color: TEXT, fontSize: 13 }}
        />
      </FlexWidget>
    );
  }

  return (
    <FlexWidget style={root} clickAction="OPEN_APP">
      <Header right={props.labels.reset ?? ''} />
      {props.items.map((item, i) => (
        <FlexWidget key={i} style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center', flexGap: 6 }}>
          <TextWidget text="●" style={{ color: item.color as `#${string}`, fontSize: 10 }} />
          <FlexWidget style={{ flex: 1 }}>
            <TextWidget
              text={item.name}
              maxLines={1}
              truncate="END"
              style={{ color: TEXT, fontSize: 13, fontWeight: '600' }}
            />
          </FlexWidget>
          <TextWidget text={`${item.price.toLocaleString('vi-VN')} VP`} style={{ color: MUTED, fontSize: 12, fontWeight: '700' }} />
        </FlexWidget>
      ))}
      {height >= 150 ? <TextWidget text={props.account} style={{ color: MUTED, fontSize: 10 }} /> : null}
    </FlexWidget>
  );
}
