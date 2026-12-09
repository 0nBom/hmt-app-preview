import { Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/Badge';
import { CheckIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import type { Duty } from '@/constants/duties';
import { colors, radius } from '@/constants/theme';

type Props = {
  duty: Duty;
  selected: boolean;
  onToggle: () => void;
};

/** 여러 개 고를 수 있는 직무 카드 */
export function DutyOption({ duty, selected, onToggle }: Props) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${duty.name}, ${duty.description}`}
      onPress={onToggle}
      style={[styles.card, selected && styles.cardSelected]}
    >
      <View style={[styles.box, selected && styles.boxSelected]}>
        {selected && <CheckIcon size={11} />}
      </View>
      <View style={styles.texts}>
        <Text style={styles.title}>{duty.name}</Text>
        <Text style={styles.sub}>{duty.description}</Text>
      </View>
      {duty.receivesCrisisAlert && <Badge label="위기 알림" tone="alert" />}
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
  box: {
    width: 17,
    height: 17,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: colors.ink4,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxSelected: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 14, fontWeight: '700' },
  sub: { fontSize: 11.5, color: colors.ink3 },
});
