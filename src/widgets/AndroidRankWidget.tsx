// Widget được dựng thành cây mô tả (không phải component React thật) → tắt React Compiler cho file này.
'use no memo';

import { createMMKV } from 'react-native-mmkv';
import { FlexWidget, ImageWidget, TextWidget, type FlexWidgetStyle } from 'react-native-android-widget';

/**
 * Widget "Rank" cho Android (Pro): huy hiệu rank, tên rank, RR hiện tại, RR trận gần nhất.
 * Tác vụ nền vẽ widget chỉ đọc dữ liệu app đã lưu sẵn (không gọi mạng).
 */
export const RANK_WIDGET_NAME = 'RankWidget';

export interface RankWidgetProps {
  account: string;
  tierName: string;
  /** Màu rank dạng #RRGGBB. */
  color: string;
  icon: string | null;
  rr: number;
  /** Bất Tử trở lên: RR không có mốc 100. */
  uncapped?: boolean;
  lastDelta: number | null;
  /** Đã khóa vì không còn Pro. */
  locked: boolean;
  labels: { empty: string; locked: string; last: string };
}

const store = createMMKV({ id: 'valo-widget' });
const KEY = 'rank';

const BG = '#0F1923' as const;
const MUTED = '#8B978F' as const;
const TEXT = '#ECE8E1' as const;
const WIN = '#4CD3A1' as const;
const LOSS = '#FF4655' as const;

export function saveRankWidgetProps(props: RankWidgetProps): void {
  store.set(KEY, JSON.stringify(props));
}

export function readRankWidgetProps(): RankWidgetProps | null {
  const raw = store.getString(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as RankWidgetProps;
  } catch {
    return null;
  }
}

export function AndroidRankWidget({ props }: { props: RankWidgetProps | null }) {
  const root: FlexWidgetStyle = {
    height: 'match_parent',
    width: 'match_parent',
    backgroundColor: BG,
    borderRadius: 16,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    flexGap: 12,
  };

  if (!props || !props.account || props.locked) {
    return (
      <FlexWidget style={root} clickAction="OPEN_APP">
        <TextWidget
          text={(props?.locked ? props.labels.locked : props?.labels.empty) ?? 'Mở app để tải rank'}
          style={{ color: TEXT, fontSize: 13 }}
        />
      </FlexWidget>
    );
  }

  const color = (/^#[0-9A-Fa-f]{6}$/.test(props.color) ? props.color : TEXT) as `#${string}`;
  const delta = props.lastDelta;
  return (
    <FlexWidget style={root} clickAction="OPEN_APP">
      {props.icon && /^https:/.test(props.icon) ? (
        <ImageWidget image={props.icon as `https:${string}`} imageWidth={56} imageHeight={56} />
      ) : null}
      <FlexWidget style={{ flexDirection: 'column', flex: 1, flexGap: 2 }}>
        <TextWidget text={props.tierName} maxLines={1} truncate="END" style={{ color, fontSize: 18, fontWeight: '900' }} />
        <TextWidget text={props.uncapped ? `${props.rr} RR` : `${props.rr} / 100 RR`} style={{ color: TEXT, fontSize: 14, fontWeight: '700' }} />
        {delta !== null && delta !== 0 ? (
          <TextWidget
            text={`${delta > 0 ? '+' : ''}${delta} RR ${props.labels.last}`}
            style={{ color: delta > 0 ? WIN : LOSS, fontSize: 12, fontWeight: '700' }}
          />
        ) : null}
        <TextWidget text={props.account} maxLines={1} truncate="END" style={{ color: MUTED, fontSize: 11 }} />
      </FlexWidget>
    </FlexWidget>
  );
}
