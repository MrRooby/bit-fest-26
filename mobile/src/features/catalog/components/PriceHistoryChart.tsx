/**
 * Wykres historii cen z ostatnich 14 dni (deterministyczne dane przykładowe wokół ceny bazowej).
 */
import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { Circle, G, Path, Polygon, Polyline, Text as SvgText } from 'react-native-svg';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';
import { Card } from '@/ui/Card';

type Props = {
  id: number;
  name: string;
  basePrice: number | null;
};

function fmt(value: number): string {
  return value.toFixed(2).replace('.', ',');
}

function buildSeries(id: number, name: string, basePrice: number | null) {
  const base = basePrice && basePrice > 0 ? basePrice : 25;
  const rawKey = `${id}${name}`;
  let seed = 0;
  for (let i = 0; i < rawKey.length; i += 1) {
    seed = (seed * 31 + rawKey.charCodeAt(i)) >>> 0;
  }

  const values: number[] = [];
  for (let i = 0; i < 14; i += 1) {
    const val = Math.max(
      0.5,
      base *
        (1 +
          Math.sin(i * 0.82 + (seed % 17)) * 0.065 +
          Math.cos(i * 0.39 + (seed % 11)) * 0.045 +
          (i - 13) * 0.006),
    );
    values.push(val);
  }

  const low = Math.floor(Math.min(...values) * 0.9);
  const high = Math.ceil(Math.max(...values) * 1.1);
  const range = Math.max(1, high - low);

  const now = new Date();
  const dates = values.map((_, i) => {
    const d = new Date(now);
    d.setDate(now.getDate() - (13 - i));
    return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
  });

  return { values, low, high, range, dates };
}

export function PriceHistoryChart({ id, name, basePrice }: Props) {
  const { colors } = useAppTheme();
  const t = useT();

  const { values, low, high, range, dates } = useMemo(
    () => buildSeries(id, name, basePrice),
    [id, name, basePrice],
  );

  const x = (i: number) => 45 + (i * 255) / 13;
  const y = (v: number) => 124 - ((v - low) / range) * 98;

  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const area = `${x(0).toFixed(1)},124 ${points} ${x(13).toFixed(1)},124`;
  const gridLevels = [high, (high + low) / 2, low];
  const gridPath = gridLevels.map((v) => `M45 ${y(v).toFixed(1)} H300`).join(' ');

  return (
    <Card>
      <AppText bold color={colors.accent} style={styles.title}>
        Historia cen · 14 dni
      </AppText>
      <AppText variant="small" style={styles.subtitle}>
        Przykładowe, wygenerowane dane · cena w zł
      </AppText>
      <Svg viewBox="0 0 320 166" width="100%" height={166}>
        <Path d={gridPath} stroke={colors.line} strokeWidth={1} strokeDasharray="3 3" fill="none" />
        <Path d="M45 26 V124 H300" stroke={colors.line} strokeWidth={1} fill="none" />
        <G fill={colors.muted} fontSize={9}>
          {gridLevels.map((v, idx) => (
            <SvgText key={idx} x={39} y={y(v) + 3} textAnchor="end">
              {Number.isInteger(v) ? String(v) : v.toFixed(1)}
            </SvgText>
          ))}
          {[0, 6, 13].map((i) => (
            <SvgText
              key={i}
              x={x(i)}
              y={146}
              textAnchor={i === 0 ? 'start' : i === 13 ? 'end' : 'middle'}
            >
              {dates[i]}
            </SvgText>
          ))}
          <SvgText x={6} y={160} textAnchor="start">
            {t('Cena (zł)')}
          </SvgText>
          <SvgText x={172.5} y={160} textAnchor="middle">
            {t('Dzień')}
          </SvgText>
        </G>
        <Polygon points={area} fill={colors.accent} fillOpacity={0.12} />
        <Polyline
          points={points}
          fill="none"
          stroke={colors.accent}
          strokeWidth={2.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle cx={x(13)} cy={y(values[13])} r={4} fill={colors.accent} stroke={colors.panel} strokeWidth={2} />
      </Svg>
      <AppText raw variant="small" style={styles.footer}>
        {`${t('Początek')}: ${fmt(values[0])} zł · ${t('Teraz')}: `}
        <AppText raw bold color={colors.accent} variant="small">
          {`${fmt(values[13])} zł`}
        </AppText>
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 13, marginBottom: 2 },
  subtitle: { marginBottom: 8 },
  footer: { marginTop: 4 },
});
