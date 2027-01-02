import { View } from 'react-native';
import Svg, { Circle, Line, Polyline } from 'react-native-svg';

import { formatMetric, type MetricKind, type MetricPoint } from '@/domain/tracking/metrics';
import { colorTokens, Text, toRgbString, useTheme } from '@/ui';

import { CHART_BOX, chartDescription, chartDots, pointDate } from './chart';

/**
 * O gráfico de um exercício (decisão 149): a linha das sessões, com o maior valor em cima, o menor
 * embaixo e a primeira e a última data. Para o leitor de tela é uma imagem só, lida pela
 * descrição; os valores vêm também na lista em texto, abaixo do gráfico.
 */
export function ExerciseChart({ kind, points }: { kind: MetricKind; points: MetricPoint[] }) {
  const { colorScheme } = useTheme();
  const tokens = colorTokens[colorScheme];
  const primary = toRgbString(tokens.primary);
  const values = points.map((p) => p.value);
  const dots = chartDots(values);
  const { width, height, padding } = CHART_BOX;
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={chartDescription(kind, points)}
      className="gap-1"
      testID="chart"
    >
      <Text variant="caption" testID="chart-max">
        {formatMetric(kind, Math.max(...values))}
      </Text>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line
          x1={padding}
          y1={height - padding}
          x2={width - padding}
          y2={height - padding}
          stroke={toRgbString(tokens.border)}
          strokeWidth={1}
        />
        {dots.length > 1 ? (
          <Polyline
            points={dots.map((d) => `${d.x},${d.y}`).join(' ')}
            fill="none"
            stroke={primary}
            strokeWidth={2}
          />
        ) : null}
        {dots.map((d, i) => (
          <Circle
            key={points[i]!.sessionId}
            cx={d.x}
            cy={d.y}
            r={4}
            fill={primary}
            testID={`chart-dot-${i}`}
          />
        ))}
      </Svg>
      <Text variant="caption" testID="chart-min">
        {formatMetric(kind, Math.min(...values))}
      </Text>
      <View className="flex-row justify-between">
        <Text variant="caption">{pointDate(first)}</Text>
        {points.length > 1 ? <Text variant="caption">{pointDate(last)}</Text> : null}
      </View>
    </View>
  );
}
