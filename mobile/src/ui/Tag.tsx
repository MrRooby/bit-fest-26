/** Znacznik `.tag` z projektu: domyślny (akcent), `warn` (czerwony), `good` (zielony). */
import { StyleSheet, View } from 'react-native';

import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

type Props = { label: string; tone?: 'default' | 'warn' | 'good'; raw?: boolean };

export function Tag({ label, tone = 'default', raw }: Props) {
  const { colors } = useAppTheme();
  const color = tone === 'warn' ? colors.red : tone === 'good' ? colors.green : colors.accent;
  const border = tone === 'default' ? colors.line : color;
  return (
    <View style={[styles.tag, { borderColor: border }]}>
      <AppText raw={raw} color={color} style={styles.text}>
        {label}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { alignSelf: 'flex-start', borderWidth: 1, paddingVertical: 3, paddingHorizontal: 5, marginTop: 4, marginRight: 5 },
  text: { fontSize: 9, textTransform: 'uppercase' },
});
