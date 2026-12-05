/** Pole formularza z projektu: etykieta `.field` i pole `.input`. */
import { useState } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useT } from '@/i18n/useT';
import { FONT } from '@/theme/typography';
import { useAppTheme } from '@/theme/useAppTheme';

import { AppText } from './AppText';

type Props = TextInputProps & {
  label?: string;
  error?: string | null;
};

export function Field({ label, error, style, placeholder, multiline, onFocus, onBlur, ...rest }: Props) {
  const { colors } = useAppTheme();
  const t = useT();
  const [focused, setFocused] = useState(false);

  return (
    <View>
      {label ? <AppText variant="label">{label}</AppText> : null}
      <TextInput
        {...rest}
        multiline={multiline}
        placeholder={placeholder ? t(placeholder) : undefined}
        placeholderTextColor={colors.placeholder}
        selectionColor={colors.accent}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[
          styles.input,
          multiline && styles.multiline,
          {
            backgroundColor: colors.inputBg,
            borderColor: error ? colors.red : focused ? colors.accent : colors.line,
            color: colors.text,
            fontFamily: FONT.regular,
          },
          style,
        ]}
      />
      {error ? (
        <AppText variant="small" color={colors.red} style={styles.error} raw>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 46, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 10, fontSize: 15 },
  multiline: { minHeight: 100, textAlignVertical: 'top' },
  error: { marginTop: 5 },
});
