import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/Badge';
import { Text } from '@/components/Text';
import type { Role } from '@/constants/roles';
import { colors, radius } from '@/constants/theme';

type Props = {
  role: Role;
  selected: boolean;
  onSelect: () => void;
};

export function RoleOption({ role, selected, onSelect }: Props) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${role.name}, ${role.description}`}
      onPress={onSelect}
      style={[styles.card, selected && styles.cardSelected]}
    >
      <View style={[styles.radio, selected && styles.radioSelected]} />
      <View style={styles.texts}>
        <Text style={styles.title}>{role.name}</Text>
        <Text style={styles.sub}>{role.description}</Text>
      </View>
      {role.receivesCrisisAlert && <Badge label="위기 알림" tone="alert" />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 13,
  },
  cardSelected: {
    borderWidth: 2,
    borderColor: colors.primary,
    paddingHorizontal: 11,
    paddingVertical: 12,
  },
  radio: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.ink4,
    backgroundColor: '#fff',
  },
  radioSelected: {
    borderWidth: 5,
    borderColor: colors.primary,
  },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 11.5, color: colors.ink3 },
});
