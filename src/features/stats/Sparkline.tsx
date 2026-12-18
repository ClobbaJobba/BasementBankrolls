import { useState } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Polyline } from 'react-native-svg';

import { colors } from '../../ui/theme';

/**
 * A tiny running-total line with no axes, for the Overview card: it starts at 0, steps
 * through each session's total, and is drawn in win green or loss red by where it ends.
 */
export function Sparkline({ values, height = 44 }: { values: number[]; height?: number }) {
  const [width, setWidth] = useState(0);
  const all = [0, ...values];
  const lo = Math.min(...all);
  const hi = Math.max(...all);
  const spread = hi - lo || 1;
  const pad = 3;
  const x = (i: number) => pad + (i / Math.max(1, all.length - 1)) * (width - pad * 2);
  const y = (c: number) => pad + (1 - (c - lo) / spread) * (height - pad * 2);
  const last = all[all.length - 1];
  const color = last > 0 ? colors.win : last < 0 ? colors.loss : colors.muted;
  return (
    <View style={{ height }} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} accessible={false} importantForAccessibility="no-hide-descendants">
      {width > 0 && values.length > 0 ? (
        <Svg width={width} height={height}>
          <Line x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} stroke={colors.border} strokeWidth={1} strokeDasharray="3 3" />
          <Polyline
            points={all.map((c, i) => `${x(i)},${y(c)}`).join(' ')}
            fill="none"
            stroke={color}
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        </Svg>
      ) : null}
    </View>
  );
}
