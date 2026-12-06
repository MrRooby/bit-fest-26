/** Pole pytania do kaczki (`.chat-compose`): limit znaków z `/api/assistant/status`. */
import { Send } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { FONT } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';
import { AppText } from '@/ui/AppText';

import { charsLeft } from '../logic';

type Props = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  sending: boolean;
  disabled?: boolean;
  maxChars: number;
  onFocus?: () => void;
  onBlur?: () => void;
};

export function AskCompose({ value, onChange, onSend, sending, disabled, maxChars, onFocus, onBlur }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const left = charsLeft(value, maxChars);
  const canSend = !disabled && !sending && value.trim().length > 0 && (left === null || left >= 0);
  return (
    <View style={[styles.compose, { borderTopColor: colors.line }]}>
      <View style={styles.field}>
        <TextInput
          value={value}
          onChangeText={onChange}
          onFocus={onFocus}
          onBlur={onBlur}
          multiline
          // Zapas na spacje na brzegach: backend liczy limit po ich obcięciu.
          maxLength={maxChars + 20}
          editable={!disabled}
          placeholder={t('Zapytaj kaczkę o części, naprawę albo odzysk…')}
          placeholderTextColor={colors.placeholder}
          selectionColor={colors.accent}
          accessibilityLabel={t('Pytanie do AI Kaczki')}
          style={[
            styles.input,
            { backgroundColor: colors.inputBg, borderColor: colors.line, color: colors.text, fontFamily: FONT.regular },
            disabled && styles.disabled,
          ]}
        />
        {left !== null ? (
          <AppText variant="small" raw color={left < 0 ? colors.red : colors.muted} style={styles.counter}>
            {`${Math.max(0, maxChars - left)}/${maxChars}`}
          </AppText>
        ) : null}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Wyślij pytanie')}
        accessibilityState={{ disabled: !canSend, busy: sending }}
        disabled={!canSend}
        onPress={onSend}
        style={({ pressed }) => [
          styles.send,
          { backgroundColor: colors.accent, borderColor: colors.accent },
          pressed && styles.pressed,
          !canSend && styles.disabled,
        ]}
      >
        {sending ? <ActivityIndicator size="small" color={colors.onAccent} /> : <Send size={18} color={colors.onAccent} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  compose: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderTopWidth: 1, paddingTop: 9 },
  field: { flex: 1 },
  input: {
    minHeight: 43,
    maxHeight: 110,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 12,
    textAlignVertical: 'top',
  },
  counter: { textAlign: 'right', marginTop: 3 },
  send: { minWidth: 45, height: 43, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.55 },
});
