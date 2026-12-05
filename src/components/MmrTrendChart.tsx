import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { Colors, Radius, Spacing, Type } from '@/constants/theme';
import { useT } from '@/i18n';
import type { MmrPoint } from '@/services/mmrEstimate';

const HEIGHT = 110;
const PAD = 8;

interface Props {
  points: MmrPoint[];
  tierName: (tier: number) => string;
}

/** Line chart (no SVG): estimated MMR (Elo) vs actual rank per match, on the tier scale. */
export function MmrTrendChart({ points, tierName }: Props) {
  const t = useT();
  const [width, setWidth] = useState(0);

  const values = points.flatMap((p) => [p.rank, p.mmr]);
  let lo = Math.floor(Math.min(...values));
  let hi = Math.ceil(Math.max(...values));
  if (hi - lo < 1) hi = lo + 1;

  const innerW = Math.max(0, width - PAD * 2);
  const innerH = HEIGHT - PAD * 2;
  const x = (i: number) => PAD + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD + (1 - (v - lo) / (hi - lo)) * innerH;

  const grid: number[] = [];
  for (let v = lo; v <= hi; v++) grid.push(v);

  const first = points[0]!;
  const last = points[points.length - 1]!;
  const change = Math.round((last.mmr - first.mmr) * 2) / 2;

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={styles.kicker}>{t('DIỄN BIẾN MMR (ELO)')}</Text>
        <Text style={[styles.change, { color: change > 0 ? Colors.win : change < 0 ? Colors.loss : Colors.textMuted }]}>
          {change === 0
            ? t('Không đổi trong {n} trận', { n: points.length })
            : change > 0
              ? t('+{d} bậc trong {n} trận', { d: change, n: points.length })
              : t('−{d} bậc trong {n} trận', { d: -change, n: points.length })}
        </Text>
      </View>

      <View style={styles.chart} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        {width > 0 && (
          <>
            {/* Lines at tier boundaries; each tier's name sits in the middle of its band. */}
            {grid.map((v) => (
              <View key={`g${v}`} style={[styles.grid, { top: y(v) }]} />
            ))}
            {grid.slice(0, -1).map((v) => (
              <Text key={`l${v}`} style={[styles.gridLabel, { top: y(v + 0.5) - 6 }]} numberOfLines={1}>
                {tierName(v)}
              </Text>
            ))}
            <Series points={points} pick={(p) => p.mmr} x={x} y={y} color={Colors.accent} thickness={3} dot />
            {/* Thin rank line on top so it stays visible where it overlaps the MMR line. */}
            <Series points={points} pick={(p) => p.rank} x={x} y={y} color={Colors.text} thickness={1.5} />
          </>
        )}
      </View>

      <View style={styles.legend}>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, { backgroundColor: Colors.accent }]} />
          <Text style={styles.legendText}>{t('MMR (Elo) ước tính')}</Text>
        </View>
        <View style={styles.legendItem}>
          <View style={[styles.swatch, styles.swatchThin, { backgroundColor: Colors.text }]} />
          <Text style={styles.legendText}>{t('Rank thật')}</Text>
        </View>
      </View>
    </View>
  );
}

function Series({
  points,
  pick,
  x,
  y,
  color,
  thickness,
  dot,
}: {
  points: MmrPoint[];
  pick: (p: MmrPoint) => number;
  x: (i: number) => number;
  y: (v: number) => number;
  color: string;
  thickness: number;
  dot?: boolean;
}) {
  return (
    <>
      {points.slice(1).map((p, i) => {
        const x1 = x(i);
        const y1 = y(pick(points[i]!));
        const x2 = x(i + 1);
        const y2 = y(pick(p));
        const len = Math.hypot(x2 - x1, y2 - y1);
        const angle = Math.atan2(y2 - y1, x2 - x1);
        return (
          <View
            key={`s${p.matchId}`}
            style={{
              position: 'absolute',
              left: (x1 + x2) / 2 - len / 2,
              top: (y1 + y2) / 2 - thickness / 2,
              width: len,
              height: thickness,
              borderRadius: thickness / 2,
              backgroundColor: color,
              transform: [{ rotate: `${angle}rad` }],
            }}
          />
        );
      })}
      {dot && (
        <View
          style={[
            styles.dot,
            { backgroundColor: color, left: x(points.length - 1) - 4, top: y(pick(points[points.length - 1]!)) - 4 },
          ]}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: Spacing.xs },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: Spacing.sm },
  kicker: { color: Colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  change: { fontSize: 12, fontWeight: '800' },
  chart: { height: HEIGHT, backgroundColor: Colors.surfaceAlt, borderRadius: Radius.sm, overflow: 'hidden' },
  grid: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: Colors.border },
  gridLabel: { position: 'absolute', left: 6, color: Colors.textDim, fontSize: 9, fontWeight: '700' },
  dot: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  legend: { flexDirection: 'row', gap: Spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  swatch: { width: 12, height: 3, borderRadius: 2 },
  swatchThin: { height: 1.5 },
  legendText: { ...Type.caption, fontSize: 11 },
});
