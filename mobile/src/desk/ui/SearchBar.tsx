/** Wyszukiwarka z atrapy: pole z lupą i opcjonalnie wybór miasta, od którego liczymy odległości. */
import { StyleSheet, TextInput, View } from 'react-native';

import { CITIES, useDeskState } from '../state';
import { DESK_FONT, useDesk } from '../theme/useDesk';
import { Icon } from './kit';
import { Select } from './Select';

export function SearchBar({ value, onChange, placeholder, withWhere }: { value: string; onChange: (v: string) => void; placeholder: string; withWhere?: boolean }) {
  const c = useDesk();
  const { where, setWhere } = useDeskState();
  return (
    <View style={[st.bar, { borderColor: c.line2, backgroundColor: c.bg }]}>
      <Icon name="search" size={20} color={c.content} style={{ marginLeft: 14 }} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={c.dim}
        style={[st.input, { color: c.text, fontFamily: DESK_FONT.regular }, { outlineStyle: 'none' } as object]}
      />
      {withWhere ? (
        <View style={[st.where, { borderLeftColor: c.line2 }]}>
          <Select bare icon="where" value={where} onChange={setWhere} options={Object.keys(CITIES).map((k) => ({ value: k, label: k }))} />
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, minWidth: 420, maxWidth: 640, flexGrow: 1, flexShrink: 1, zIndex: 20 },
  input: { flex: 1, fontSize: 16, paddingVertical: 12, paddingHorizontal: 12 },
  where: { width: 190, borderLeftWidth: 1 },
});
