import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { Description, Title } from '@/components/Text';
import { colors, MAX_APP_WIDTH } from '@/constants/theme';

/** 시안 범위 밖: 자리만 잡아 둔 화면 */
export default function Placeholder() {
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        <AppHeader />
        <View style={styles.body}>
          <Title>내 기록</Title>
          <Description>내가 남긴 기록과 진행 상태 화면은 다음 단계에서 만들어요.</Description>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20 },
});
