import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { LockIcon } from '@/components/Icons';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { colors } from '@/constants/theme';
import { STAFF_NAME, useOnboarding } from '@/features/onboarding/OnboardingContext';
import { QrScanner, type ScanState } from '@/features/onboarding/QrScanner';
import { StepCard } from '@/features/onboarding/StepCard';

/** 1단계: 이 폰을 업무 기기로 등록 (QR 스캔) */
export default function DeviceRegisterScreen() {
  const { deviceRegistered, setDeviceRegistered } = useOnboarding();
  const [scan, setScan] = useState<ScanState>(deviceRegistered ? 'success' : 'idle');
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  const startScan = () => {
    if (deviceRegistered) {
      router.push('/onboarding/role');
      return;
    }
    // 시연용: 실제 구현 시 카메라에서 QR 토큰을 읽어 서버에 기기 등록 요청
    setScan('scanning');
    later(() => setScan('success'), 1600);
    later(() => {
      setDeviceRegistered(true);
      router.push('/onboarding/role');
    }, 2200);
  };

  return (
    <Screen
      footer={
        <Button
          label={scan === 'scanning' ? 'QR 찾는 중…' : deviceRegistered ? '다음' : 'QR 스캔하기'}
          disabled={scan === 'scanning'}
          onPress={startScan}
        />
      }
    >
      <Title>이 폰을 업무 기기로 등록합니다</Title>
      <Description>
        처음 한 번만 하면 됩니다.{'\n'}다음부터는 지문이나 PIN으로 바로 열립니다.
      </Description>

      <View style={styles.steps}>
        <StepCard
          index={1}
          status="done"
          title="신원 확인 완료"
          subtitle={`학교 계정 · 교직원 확인됨 ${STAFF_NAME}`}
        />
        <StepCard
          index={2}
          status={deviceRegistered ? 'done' : 'active'}
          title="기기 등록"
          subtitle={
            deviceRegistered
              ? '이 폰이 업무 기기로 등록됐어요'
              : '교무실 PC 관리화면에 뜬 QR을 비춰주세요'
          }
        >
          {!deviceRegistered && <QrScanner state={scan} />}
        </StepCard>
        <StepCard
          index={3}
          status={deviceRegistered ? 'active' : 'todo'}
          title="직무 신청 · 앱 잠금"
          subtitle="위기 알림 직무는 연락처도 받아요"
        />
      </View>

      <View style={styles.note}>
        <View style={styles.noteIcon}>
          <LockIcon />
        </View>
        <Text style={styles.noteText}>
          학교 와이파이에 연결됐다고 접속되는 건 아닙니다.{'\n'}등록된 기기와 교직원 계정이 함께
          확인돼야 열립니다.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  steps: { marginTop: 22, gap: 10 },
  note: { flexDirection: 'row', gap: 6, marginTop: 18 },
  noteIcon: { marginTop: 2 },
  noteText: { flex: 1, fontSize: 11, lineHeight: 17, color: colors.ink3 },
});
