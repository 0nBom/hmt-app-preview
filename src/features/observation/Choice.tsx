import { Pressable, StyleSheet } from 'react-native';

import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

type CodeButtonProps = {
  code: string;
  label: string;
  example: string | null;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
  /** 길게 누르면 관찰 예시를 보여준다 */
  onLongPress?: () => void;
};

/** 어려움 항목 버튼: 이름(왼쪽) · 코드(오른쪽) */
export function CodeButton({ code, label, example, selected, disabled, onPress, onLongPress }: CodeButtonProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`${label}, ${code}`}
      accessibilityHint={example ? `예시: ${example}` : undefined}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.code,
        selected && styles.codeOn,
        disabled && !selected && styles.dim,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.codeLabel, selected && styles.codeLabelOn]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.codeTag, selected && styles.codeTagOn]}>{code}</Text>
    </Pressable>
  );
}

/** 강점 버튼 (연두) */
export function StrengthButton({ code, label, example, selected, disabled, onPress, onLongPress }: CodeButtonProps) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected, disabled }}
      accessibilityLabel={`강점 ${label}, ${code}`}
      accessibilityHint={example ? `예시: ${example}` : undefined}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={350}
      style={({ pressed }) => [
        styles.strength,
        selected && styles.strengthOn,
        disabled && !selected && styles.dim,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.strengthLabel, selected && styles.strengthLabelOn]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

type PillProps = {
  label: string;
  selected: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
  /** 줄을 채워 같은 폭으로 나눈다 (강도) */
  fill?: boolean;
};

/** 강도·장소처럼 하나만 고르는 알약 버튼. 다시 누르면 선택이 풀린다. */
export function Pill({ label, selected, onPress, accessibilityLabel, fill }: PillProps) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={accessibilityLabel ?? label}
      onPress={onPress}
      hitSlop={3}
      style={({ pressed }) => [
        styles.pill,
        fill && styles.pillFill,
        selected && styles.pillOn,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.pillLabel, selected && styles.pillLabelOn]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  code: {
    flexBasis: '45%',
    flexGrow: 1,
    maxWidth: '49.2%',
    height: 44,
    paddingHorizontal: 11,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  codeOn: {
    borderWidth: 2,
    paddingHorizontal: 10,
    borderColor: colors.primary,
    backgroundColor: colors.primarySoft,
  },
  codeLabel: { flex: 1, fontSize: 14, fontWeight: '600' },
  codeLabelOn: { color: colors.primaryInk, fontWeight: '700' },
  codeTag: { fontSize: 10.5, color: colors.ink3 },
  codeTagOn: { color: colors.primaryInk },

  strength: {
    flexBasis: '45%',
    flexGrow: 1,
    maxWidth: '49.2%',
    height: 40,
    paddingHorizontal: 11,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  strengthOn: {
    borderWidth: 2,
    paddingHorizontal: 10,
    borderColor: colors.limeLine,
    backgroundColor: colors.lime,
  },
  strengthLabel: { fontSize: 13.5, fontWeight: '500' },
  strengthLabelOn: { color: colors.limeInk, fontWeight: '700' },

  pill: {
    height: 36,
    paddingHorizontal: 15,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillFill: { flex: 1 },
  pillOn: { borderWidth: 2, paddingHorizontal: 14, borderColor: colors.blue, backgroundColor: colors.blueSoft },
  pillLabel: { fontSize: 13.5, color: colors.ink2 },
  pillLabelOn: { color: colors.blueInk, fontWeight: '600' },

  dim: { opacity: 0.45 },
  pressed: { transform: [{ scale: 0.98 }] },
});
