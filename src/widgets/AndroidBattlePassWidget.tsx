// The widget is built as a description tree (not a real React component) → disable React Compiler for this file.
'use no memo';

import { createMMKV } from 'react-native-mmkv';
import { FlexWidget, TextWidget, type FlexWidgetStyle } from 'react-native-android-widget';

import { battlePassPace } from '@/services/battlePassPace';

/**
 * Android "Battle Pass" widget (Pro): current level, XP remaining, days left in the Act,
 * XP/day needed and weekly missions. Days + XP/day are recomputed at render time (the background task redraws every 30 minutes).
 */
export const BP_WIDGET_NAME = 'BattlePassWidget';

export interface BattlePassWidgetProps {
  account: string;
  level: number;
  maxLevel: number;
  remainingXp: number;
  pendingWeeklyXp: number;
  endsAt: number | null;
  weeklyDone: number;
  weeklyTotal: number;
  locked: boolean;
  /** Thousands separator for the app language ('.' or ','). */
  sep: string;
  labels: {
    empty: string;
    locked: string;
    /** Contains {level} and {max}. */
    level: string;
    remaining: string;
    /** Contains {n}. */
    days: string;
    /** Contains {xp}. */
    perDay: string;
    done: string;
    ended: string;
    /** Contains {done}, {total}, {xp}. */
    weekly: string;
    weeklyDone: string;
  };
}

const store = createMMKV({ id: 'valo-widget' });
const KEY = 'battlepass';

const BG = '#0F1923' as const;
const TRACK = '#22303C' as const;
const MUTED = '#8B978F' as const;
const TEXT = '#ECE8E1' as const;
const ACCENT = '#FF4655' as const;
const DONE = '#4CD3A1' as const;

export function saveBattlePassWidgetProps(props: BattlePassWidgetProps): void {
  store.set(KEY, JSON.stringify(props));
}

export function readBattlePassWidgetProps(): BattlePassWidgetProps | null {
  const raw = store.getString(KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as BattlePassWidgetProps;
  } catch {
    return null;
  }
}

const fill = (tpl: string, vars: Record<string, string | number>) =>
  tpl.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));

function fmt(n: number, sep: string) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
}

export function AndroidBattlePassWidget({
  props,
  height,
  now,
}: {
  props: BattlePassWidgetProps | null;
  height: number;
  now: number;
}) {
  const root: FlexWidgetStyle = {
    height: 'match_parent',
    width: 'match_parent',
    backgroundColor: BG,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'column',
    justifyContent: 'center',
    flexGap: 5,
  };

  if (!props || !props.account || props.locked) {
    return (
      <FlexWidget style={{ ...root, alignItems: 'center' }} clickAction="OPEN_APP">
        <TextWidget
          text={(props?.locked ? props.labels.locked : props?.labels.empty) ?? 'Mở app để tải Battle Pass'}
          style={{ color: TEXT, fontSize: 13 }}
        />
      </FlexWidget>
    );
  }

  const { labels, sep } = props;
  const finished = props.maxLevel > 0 && props.level >= props.maxLevel;
  const ratio = props.maxLevel ? Math.min(1, props.level / props.maxLevel) : 0;
  // Progress bar = 2 blocks split by weight (widgets have no % width).
  const filled = Math.round(ratio * 1000);
  const { daysLeft, perDay } = battlePassPace(props.remainingXp, props.pendingWeeklyXp, props.endsAt, now);
  const ended = daysLeft === 0;
  const compact = height < 110;

  let paceText: string;
  let paceColor: `#${string}` = ACCENT;
  if (finished) {
    paceText = labels.done;
    paceColor = DONE;
  } else if (ended) {
    paceText = labels.ended;
    paceColor = MUTED;
  } else if (perDay !== null) {
    paceText = fill(labels.perDay, { xp: fmt(perDay, sep) });
  } else {
    paceText = '';
  }

  // Once maxed, days remaining no longer matter → only show "✓ Completed".
  const daysText = daysLeft !== null && !ended && !finished ? fill(labels.days, { n: daysLeft }) : '';
  const remainingText = finished ? '' : `${fmt(props.remainingXp, sep)} ${labels.remaining}`;
  const weeklyText =
    props.weeklyTotal > 0
      ? props.weeklyDone >= props.weeklyTotal
        ? labels.weeklyDone
        : fill(labels.weekly, { done: props.weeklyDone, total: props.weeklyTotal, xp: fmt(props.pendingWeeklyXp, sep) })
      : '';

  return (
    <FlexWidget style={root} clickAction="OPEN_APP">
      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', alignItems: 'center' }}>
        <TextWidget text="BATTLE PASS" style={{ color: MUTED, fontSize: 11, fontWeight: '800', letterSpacing: 0.15 }} />
        <FlexWidget style={{ flex: 1 }} />
        <TextWidget
          text={fill(labels.level, { level: Math.min(props.level, props.maxLevel), max: props.maxLevel })}
          style={{ color: TEXT, fontSize: compact ? 14 : 16, fontWeight: '900' }}
        />
      </FlexWidget>

      <FlexWidget
        style={{ flexDirection: 'row', width: 'match_parent', height: 6, backgroundColor: TRACK, borderRadius: 3 }}>
        {filled > 0 ? (
          <FlexWidget style={{ flex: filled, height: 'match_parent', backgroundColor: finished ? DONE : ACCENT, borderRadius: 3 }} />
        ) : null}
        {filled < 1000 ? <FlexWidget style={{ flex: 1000 - filled, height: 'match_parent' }} /> : null}
      </FlexWidget>

      {compact ? (
        <TextWidget
          text={[remainingText, daysText, paceText].filter(Boolean).join(' · ')}
          maxLines={1}
          truncate="END"
          style={{ color: TEXT, fontSize: 12, fontWeight: '700' }}
        />
      ) : (
        // Widgets don't support Fragment (<>…</>) → wrap in a FlexWidget.
        <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', flexGap: 5 }}>
          <TextWidget
            text={[remainingText, daysText].filter(Boolean).join(' · ') || paceText}
            maxLines={1}
            truncate="END"
            style={{ color: remainingText || daysText ? TEXT : paceColor, fontSize: 13, fontWeight: '700' }}
          />
          {paceText && (remainingText || daysText) ? (
            <TextWidget text={paceText} maxLines={1} truncate="END" style={{ color: paceColor, fontSize: 13, fontWeight: '800' }} />
          ) : null}
          {weeklyText ? (
            <TextWidget text={weeklyText} maxLines={1} truncate="END" style={{ color: MUTED, fontSize: 11 }} />
          ) : null}
          <TextWidget text={props.account} maxLines={1} truncate="END" style={{ color: MUTED, fontSize: 10 }} />
        </FlexWidget>
      )}
    </FlexWidget>
  );
}
