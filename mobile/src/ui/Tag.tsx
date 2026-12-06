/** Znacznik `.tag` z projektu: domyślny (akcent), `warn` (czerwony), `good` (zielony). Podpis zawsze od wielkiej litery. */
import { StyleSheet, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

type Props = { label: string; tone?: 'default' | 'warn' | 'good' | 'info'; raw?: boolean };

export function Tag({ label, tone = 'default', raw }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const text = raw ? label : t(label);
  const shown = text.charAt(0).toLocaleUpperCase() + text.slice(1);
  const color =
    tone === 'warn' ? colors.red : tone === 'good' ? colors.green : tone === 'info' ? colors.info : colors.accent;
  const border = tone === 'default' ? colors.line : color;
  return (
    <View style={[styles.tag, { borderColor: border }]}>
      <AppText raw color={color} style={styles.text}>
        {shown}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { alignSelf: 'flex-start', borderWidth: 1, paddingVertical: 3, paddingHorizontal: 5, marginTop: 4, marginRight: 5 },
  text: { fontSize: 11 },
});
