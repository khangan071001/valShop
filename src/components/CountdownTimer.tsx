import { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';

import { Colors } from '@/constants/theme';
import { translate } from '@/i18n';

interface Props {
  /** Unix ms của thời điểm reset (= lúc tải dữ liệu + số giây Riot trả về). */
  endAt: number;
  /** Gọi đúng một lần khi đếm về 0. */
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

/** Đồng hồ đếm ngược tính theo mốc tuyệt đối nên không bị lệch khi app chạy nền. */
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
        // Đã về 0: dừng đồng hồ (khỏi vẽ lại "00:00:00" mỗi giây) cho tới khi có giờ kết thúc mới.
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
