import { Pressable, StyleSheet } from 'react-native';

import { colors, radius } from '@/constants/theme';
import { Text } from './Text';

type Props = {
  label: string;
  onPress: () => void;
  disabled?: boolean;
};

export function Button({ label, onPress, disabled }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text style={styles.label}>{label}</Text>
    </Pressable>
  );
}

export function LinkButton({ label, onPress }: Omit<Props, 'disabled'>) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={8} style={styles.link}>
      <Text style={styles.linkLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: 50,
    borderRadius: radius.md,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: {
    backgroundColor: colors.primaryPressed,
    transform: [{ scale: 0.985 }],
  },
  disabled: {
    backgroundColor: colors.disabled,
  },
  label: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '700',
  },
  link: {
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
  linkLabel: {
    color: colors.primary,
    fontSize: 13,
    fontWeight: '700',
  },
});
