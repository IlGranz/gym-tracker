import { memo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';
import { fmtNum, fmtShortDate } from '../lib/format';
import { C, S, themed } from '../lib/theme';
import { qText } from 'quiete';

export type ChartPoint = { x: number; y: number };

/** Minimal line chart: points spaced by time, min/max labels on the y axis.
 *  Memoized: pass a memoized `points` array so a parent re-render does not redraw it. */
export const LineChart = memo(function LineChart({
  points,
  height = 160,
  unit = '',
  digits = 1,
  color = C.accentInk,
}: {
  points: ChartPoint[];
  height?: number;
  unit?: string;
  /** Decimals of the min and max labels. */
  digits?: number;
  color?: string;
}) {
  const [width, setWidth] = useState(0);

  if (points.length < 2) {
    return (
      <View style={[styles.empty, { height: height / 2 }]}>
        <Text style={styles.emptyText}>Servono almeno 2 sessioni per il grafico</Text>
      </View>
    );
  }

  const pad = { top: 12, bottom: 12, left: 6, right: 6 };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  let minY = Math.min(...ys);
  let maxY = Math.max(...ys);
  if (minY === maxY) {
    minY -= 1;
    maxY += 1;
  }
  const w = Math.max(1, width - pad.left - pad.right);
  const h = height - pad.top - pad.bottom;
  const sx = (x: number) => pad.left + (maxX === minX ? w / 2 : ((x - minX) / (maxX - minX)) * w);
  const sy = (y: number) => pad.top + h - ((y - minY) / (maxY - minY)) * h;
  const coords = points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ');

  return (
    <View>
      <View style={styles.yLabels}>
        <Text style={styles.label}>
          max {fmtNum(Number(Math.max(...ys).toFixed(digits)))}
          {unit}
        </Text>
        <Text style={styles.label}>
          min {fmtNum(Number(Math.min(...ys).toFixed(digits)))}
          {unit}
        </Text>
      </View>
      <View onLayout={(e) => setWidth(e.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 && (
          <Svg width={width} height={height}>
            <Line x1={0} x2={width} y1={sy(maxY)} y2={sy(maxY)} stroke={C.line} strokeWidth={1} />
            <Line x1={0} x2={width} y1={sy(minY)} y2={sy(minY)} stroke={C.line} strokeWidth={1} />
            <Polyline points={coords} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />
            {points.map((p, i) => (
              <Circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill={color} />
            ))}
          </Svg>
        )}
      </View>
      <View style={styles.xLabels}>
        <Text style={styles.label}>{fmtShortDate(minX)}</Text>
        <Text style={styles.label}>{fmtShortDate(maxX)}</Text>
      </View>
    </View>
  );
});

const styles = themed(() => StyleSheet.create({
  empty: { alignItems: 'center', justifyContent: 'center' },
  emptyText: { ...qText.caption, color: C.inkMuted },
  yLabels: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: S[1] },
  xLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: S[1] },
  label: { ...qText.caption, fontSize: 11, lineHeight: 14, color: C.inkMuted, fontVariant: ['tabular-nums'] },
}));
