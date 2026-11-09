import { StyleSheet, View } from 'react-native';

import { colors, radius } from '@/constants/theme';
import { Text } from './Text';

type Tone = 'alert' | 'role';

export function Badge({ label, tone }: { label: string; tone: Tone }) {
  return (
    <View style={[styles.base, styles[tone]]}>
      <Text style={[styles.text, tone === 'alert' ? styles.alertText : styles.roleText]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  base: { alignSelf: 'center' },
  alert: {
    backgroundColor: colors.orangeSoft,
    borderRadius: 5,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  role: {
    backgroundColor: colors.blueSoft,
    borderRadius: radius.pill,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  text: { fontSize: 11, fontWeight: '700' },
  alertText: { color: colors.orangeInk },
  roleText: { color: colors.blueInk, fontSize: 12 },
});
