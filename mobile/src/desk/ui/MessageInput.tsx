/**
 * Pole wiadomości: zawija tekst i rośnie z treścią (do `maxHeight`), zamiast przewijać go w bok.
 * Enter wysyła, Shift+Enter dodaje nową linię.
 */
import { useEffect, useState } from 'react';
import { TextInput, type TextInputKeyPressEvent } from 'react-native';

import { DESK_FONT, useDesk } from '../theme/useDesk';

type Props = {
  value: string;
  onChange: (v: string) => void;
  onSubmit: () => void;
  placeholder: string;
  editable?: boolean;
  maxHeight?: number;
};

const MIN = 52;

export function MessageInput({ value, onChange, onSubmit, placeholder, editable = true, maxHeight = 180 }: Props) {
  const c = useDesk();
  const [height, setHeight] = useState(MIN);
  // Po wysłaniu (pole wyczyszczone z zewnątrz) wraca do jednej linii.
  useEffect(() => {
    if (!value) setHeight(MIN);
  }, [value]);
  const onKeyPress = (e: TextInputKeyPressEvent) => {
    // Na www zdarzenie ma też `shiftKey`.
    if (e.nativeEvent.key === 'Enter' && !(e.nativeEvent as { shiftKey?: boolean }).shiftKey) {
      e.preventDefault();
      onSubmit();
    }
  };
  return (
    <TextInput
      multiline
      value={value}
      onChangeText={onChange}
      onKeyPress={onKeyPress}
      onContentSizeChange={(e) => value && setHeight(Math.min(maxHeight, Math.max(MIN, Math.ceil(e.nativeEvent.contentSize.height))))}
      editable={editable}
      placeholder={placeholder}
      placeholderTextColor={c.dim}
      style={[
        { flex: 1, height, paddingVertical: 14, paddingHorizontal: 16, fontSize: 16, lineHeight: 22, color: c.text, fontFamily: DESK_FONT.regular, backgroundColor: c.bg, textAlignVertical: 'top' },
        { outlineStyle: 'none' } as object,
      ]}
    />
  );
}
