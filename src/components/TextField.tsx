import { useState, type ComponentRef, type Ref } from 'react';
import { StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { colors, radius } from '@/constants/theme';
import { Text } from './Text';

export type TextInputRef = ComponentRef<typeof TextInput>;

type Props = Omit<TextInputProps, 'ref'> & {
  ref?: Ref<TextInputRef>;
  label: string;
  help?: string;
  error?: string;
};

export function TextField({ ref, label, help, error, style, onFocus, onBlur, ...inputProps }: Props) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      {help && <Text style={styles.help}>{help}</Text>}
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        placeholderTextColor={colors.ink4}
        {...inputProps}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[styles.input, focused && styles.inputFocused, !!error && styles.inputError, style]}
      />
      {error && <Text style={styles.error}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { marginTop: 20 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 8 },
  help: { fontSize: 11, color: colors.ink3, marginTop: -3, marginBottom: 8 },
  input: {
    height: 46,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.ink,
  },
  inputFocused: { borderColor: colors.primary },
  inputError: { borderColor: colors.danger },
  error: { fontSize: 11.5, color: colors.danger, marginTop: 6 },
});
