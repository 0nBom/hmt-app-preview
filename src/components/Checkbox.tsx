import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';
import { CheckIcon } from './Icons';
import { Text } from './Text';

type Props = {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  description?: string;
};

export function Checkbox({ checked, onChange, label, description }: Props) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={() => onChange(!checked)}
      style={styles.row}
    >
      <View style={[styles.box, checked && styles.boxOn]}>{checked && <CheckIcon size={12} />}</View>
      <View style={styles.texts}>
        <Text style={styles.label}>{label}</Text>
        {description && <Text style={styles.desc}>{description}</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  box: {
    width: 17,
    height: 17,
    marginTop: 1,
    borderRadius: 3,
    borderWidth: 1.5,
    borderColor: colors.ink4,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  texts: { flex: 1 },
  label: { fontSize: 13, fontWeight: '700' },
  desc: { fontSize: 11, color: colors.ink3, marginTop: 4 },
});
