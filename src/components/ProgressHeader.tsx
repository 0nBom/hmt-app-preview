import { StyleSheet, View } from 'react-native';

import { colors, space } from '@/constants/theme';
import { Text } from './Text';

const TOTAL = 3;

export function ProgressHeader({ step, label }: { step: number; label: string }) {
  return (
    <View
      style={styles.wrap}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: TOTAL, now: step }}
    >
      <View style={styles.track}>
        {Array.from({ length: TOTAL }, (_, i) => (
          <View key={i} style={[styles.seg, i < step && styles.segOn]} />
        ))}
      </View>
      <Text style={styles.label}>
        {step}/{TOTAL} {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: space.gutter, paddingTop: 8 },
  track: { flexDirection: 'row', gap: 4 },
  seg: { flex: 1, height: 4, borderRadius: 2, backgroundColor: colors.track },
  segOn: { backgroundColor: colors.primary },
  label: { fontSize: 11, color: colors.ink3, marginTop: 8 },
});
