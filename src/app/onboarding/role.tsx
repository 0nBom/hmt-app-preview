import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Description, Title } from '@/components/Text';
import { ROLES } from '@/constants/roles';
import { useOnboarding } from '@/features/onboarding/OnboardingContext';
import { RoleOption } from '@/features/onboarding/RoleOption';

/** 직무 신청 1/3: 맡은 직무 선택 */
export default function RoleScreen() {
  const { roleId, setRoleId, role } = useOnboarding();

  const next = () => {
    // 위기 알림을 받지 않는 직무는 연락처 단계를 건너뜀
    router.push(role.receivesCrisisAlert ? '/onboarding/contact' : '/onboarding/pending');
  };

  return (
    <Screen
      progress={{ step: 1, label: '직무 신청' }}
      footer={<Button label="다음" onPress={next} />}
    >
      <Title>맡은 직무를 알려주세요</Title>
      <Description>
        학교 관리자가 확인한 뒤 적용돼요.{'\n'}그전에는 관찰 기록만 할 수 있어요.
      </Description>

      <View style={styles.options} accessibilityRole="radiogroup">
        {ROLES.map((r) => (
          <RoleOption key={r.id} role={r} selected={r.id === roleId} onSelect={() => setRoleId(r.id)} />
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { marginTop: 22, gap: 9 },
});
