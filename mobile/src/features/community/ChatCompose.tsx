/** Pole nowej wiadomości `.chat-compose`: wieloliniowe pole i kwadratowy przycisk wyślij. */
import { Send } from 'lucide-react-native';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { useT } from '@/i18n/useT';
import { FONT } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';

import { MESSAGE_MAX } from './logic';

type Props = {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  sending: boolean;
  disabled?: boolean;
};

export function ChatCompose({ value, onChange, onSend, sending, disabled }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const canSend = !disabled && !sending && value.trim().length > 0;
  return (
    <View style={[styles.compose, { borderTopColor: colors.line }]}>
      <TextInput
        value={value}
        onChangeText={onChange}
        multiline
        maxLength={MESSAGE_MAX}
        editable={!disabled}
        placeholder={t('Napisz wiadomość…')}
        placeholderTextColor={colors.placeholder}
        selectionColor={colors.accent}
        accessibilityLabel={t('Wiadomość')}
        style={[
          styles.input,
          {
            backgroundColor: colors.inputBg,
            borderColor: colors.line,
            color: colors.text,
            fontFamily: FONT.regular,
          },
          disabled && styles.disabled,
        ]}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('Wyślij wiadomość')}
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
  input: {
    flex: 1,
    minHeight: 43,
    maxHeight: 110,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 12,
    textAlignVertical: 'top',
  },
  send: { minWidth: 45, height: 43, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.55 },
});
