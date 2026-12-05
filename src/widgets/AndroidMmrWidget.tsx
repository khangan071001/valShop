// The widget is built as a description tree (not a real React component) → disable React Compiler for this file.
'use no memo';

import { createMMKV } from 'react-native-mmkv';
import { FlexWidget, ImageWidget, TextWidget, type FlexWidgetStyle } from 'react-native-android-widget';

/**
 * Android "MMR (Elo)" widget (Pro): estimated MMR rank, offset vs the actual rank, average RR per win / loss and
 * the recent trend. The background task drawing it only reads data the app already saved (no network calls).
 */
export const MMR_WIDGET_NAME = 'MmrWidget';

export interface MmrWidgetProps {
  account: string;
  /** Locked because Pro is not active. */
  locked: boolean;
  /** null = not enough ranked wins / losses yet. */
  estimate: {
    tierName: string;
    /** Rank color as #RRGGBB. */
    color: string;
    icon: string | null;
    /** e.g. "Current rank: Gold 1 · same as rank" */
    detail: string;
    avgWin: number;
    avgLoss: number;
    /** e.g. "+1.5 tier(s) over 40 matches"; sign drives the color. */
    trend: string | null;
    trendSign: number;
  } | null;
  labels: { empty: string; locked: string; notEnough: string; kicker: string };
}

const store = createMMKV({ id: 'valo-widget' });
const KEY = 'mmr';

const BG = '#0F1923' as const;
const MUTED = '#8B978F' as const;
const TEXT = '#ECE8E1' as const;
const WIN = '#4CD3A1' as const;
const LOSS = '#FF4655' as const;

export function saveMmrWidgetProps(props: MmrWidgetProps): void {
  store.set(KEY, JSON.stringify(props));
}

export function readMmrWidgetProps(): MmrWidgetProps | null {
  const raw = store.getString(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as MmrWidgetProps;
  } catch {
    return null;
  }
}

export function AndroidMmrWidget({ props }: { props: MmrWidgetProps | null }) {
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

  if (!props || !props.account || props.locked || !props.estimate) {
    const text = !props?.account
      ? (props?.labels.empty ?? 'Mở app để tải MMR (Elo)')
      : props.locked
        ? props.labels.locked
        : props.labels.notEnough;
    return (
      <FlexWidget style={root} clickAction="OPEN_APP">
        <TextWidget text={text} maxLines={3} style={{ color: TEXT, fontSize: 13 }} />
      </FlexWidget>
    );
  }

  const e = props.estimate;
  const color = (/^#[0-9A-Fa-f]{6}$/.test(e.color) ? e.color : TEXT) as `#${string}`;
  return (
    <FlexWidget style={root} clickAction="OPEN_APP">
      {e.icon && /^https:/.test(e.icon) ? (
        <ImageWidget image={e.icon as `https:${string}`} imageWidth={52} imageHeight={52} />
      ) : null}
      <FlexWidget style={{ flexDirection: 'column', flex: 1, flexGap: 2 }}>
        <TextWidget text={props.labels.kicker} style={{ color: MUTED, fontSize: 10, fontWeight: '700' }} />
        <TextWidget text={`≈ ${e.tierName}`} maxLines={1} truncate="END" style={{ color, fontSize: 17, fontWeight: '900' }} />
        <TextWidget text={e.detail} maxLines={1} truncate="END" style={{ color: TEXT, fontSize: 11 }} />
        <FlexWidget style={{ flexDirection: 'row', flexGap: 8 }}>
          <TextWidget text={`+${e.avgWin}`} style={{ color: WIN, fontSize: 12, fontWeight: '800' }} />
          <TextWidget text={`−${e.avgLoss} RR`} style={{ color: LOSS, fontSize: 12, fontWeight: '800' }} />
        </FlexWidget>
        {e.trend ? (
          <TextWidget
            text={e.trend}
            maxLines={1}
            truncate="END"
            style={{ color: e.trendSign > 0 ? WIN : e.trendSign < 0 ? LOSS : MUTED, fontSize: 11, fontWeight: '700' }}
          />
        ) : null}
      </FlexWidget>
    </FlexWidget>
  );
}
