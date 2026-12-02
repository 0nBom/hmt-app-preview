import { StyleSheet, View } from 'react-native';

import { AlertIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

/** 홈 "위기 신호 바로 알리기"로 학생을 고르는 중일 때 학생 찾기 화면 위에 보이는 안내 */
export function CrisisPickNotice() {
  return (
    <View style={styles.box} accessibilityRole="text">
      <AlertIcon size={16} color={colors.crisis} />
      <Text style={styles.text}>학생을 고르면 바로 위기 신호 알리기로 넘어가요.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.crisisBorder,
    backgroundColor: colors.crisisSoft,
  },
  text: { flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: '600', color: colors.crisis },
});
