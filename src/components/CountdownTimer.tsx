import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { Colors } from '@/constants/theme';
import { translate } from '@/i18n';

interface Props {
  /** Unix ms of the reset time (= data load time + seconds returned by Riot). */
  endAt: number;
  /** Called exactly once when the countdown reaches 0. */
  onExpire?: () => void;
  style?: StyleProp<TextStyle>;
}

function format(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(total / 86400);
  const h = Math.floor((total % 86400) / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const hms = [h, m, s].map((n) => String(n).padStart(2, '0')).join(':');
  return days > 0 ? translate('{days}n {time}', { days, time: hms }) : hms;
}

/** Countdown based on an absolute timestamp so it doesn't drift while the app is in the background. */
export function CountdownTimer({ endAt, onExpire, style }: Props) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  useEffect(() => {
    fired.current = false;
  }, [endAt]);

  useEffect(() => {
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (!fired.current && t >= endAt) {
        fired.current = true;
        // Reached 0: stop the timer (no redrawing "00:00:00" every second) until a new end time arrives.
        clearInterval(id);
        onExpireRef.current?.();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [endAt]);

  return <Text style={[styles.text, style]}>{format(endAt - now)}</Text>;
}

const styles = StyleSheet.create({
  text: { color: Colors.text, fontVariant: ['tabular-nums'], fontWeight: '700' },
});
