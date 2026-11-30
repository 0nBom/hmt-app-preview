import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { ClockIcon } from '@/components/Icons';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { colors, radius } from '@/constants/theme';
import { useOnboarding } from '@/features/onboarding/OnboardingContext';

type Tone = 'strong' | 'ok' | 'muted';

/** 직무 신청 3/3: 관리자 승인 대기 */
export default function PendingScreen() {
  const { duties, receivesCrisisAlert, contactSaved } = useOnboarding();

  const rows: { label: string; value: string; tone: Tone }[] = [
    { label: '신청 직무', value: duties.map((d) => d.name).join(', '), tone: 'strong' },
    { label: '학교 계정', value: '확인됨', tone: 'ok' },
    { label: '등록 기기', value: '이 폰', tone: 'ok' },
    {
      label: '위기 알림 연락처',
      value: !receivesCrisisAlert ? '해당 없음' : contactSaved ? '저장됨' : '승인 후 다시 등록',
      tone: receivesCrisisAlert && contactSaved ? 'ok' : 'muted',
    },
  ];

  return (
    <Screen
      progress={{ step: 3, label: '완료' }}
      footer={<Button label="기록 화면으로" onPress={() => router.replace('/unlock')} />}
    >
      <View style={styles.hero}>
        <View style={styles.icon}>
          <ClockIcon />
        </View>
        <Title style={styles.center}>직무 승인을 기다리고 있어요</Title>
        <Description style={[styles.center, styles.heroDesc]}>학교 관리자가 확인하면 알려드릴게요.</Description>
      </View>

      <View style={styles.summary}>
        {rows.map((r) => (
          <View key={r.label} style={styles.row}>
            <Text style={styles.rowLabel}>{r.label}</Text>
            <Text style={[styles.rowValue, valueTone[r.tone]]}>{r.value}</Text>
          </View>
        ))}
      </View>

      <View style={styles.info}>
        <Text style={styles.infoTitle}>승인 전에도 할 수 있어요</Text>
        <Text style={styles.infoBody}>
          학생 관찰 기록과 위기 신호 알리기는 지금 바로 할 수 있어요.{'\n'}알림 수신과 열람은 승인 후에 열려요.
        </Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { alignItems: 'center', marginTop: 26 },
  icon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.orangeSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: { textAlign: 'center' },
  heroDesc: { marginTop: 4 },
  summary: {
    marginTop: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 9,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  rowLabel: { fontSize: 12, color: colors.ink3 },
  rowValue: { fontSize: 12, fontWeight: '700' },
  info: {
    marginTop: 10,
    backgroundColor: colors.blueSoft,
    borderRadius: radius.lg,
    padding: 12,
  },
  infoTitle: { fontSize: 12, fontWeight: '700', color: colors.blueInk },
  infoBody: { fontSize: 11, lineHeight: 17, color: colors.blueBody, marginTop: 4 },
});

const valueTone = StyleSheet.create({
  strong: { color: colors.ink },
  ok: { color: colors.primary },
  muted: { color: colors.ink3 },
});
