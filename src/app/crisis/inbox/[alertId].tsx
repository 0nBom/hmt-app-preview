import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LinkButton } from '@/components/Button';
import { AlertIcon, CheckIcon, ChevronLeftIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { crisisErrorMessage, type CrisisCode } from '@/features/crisis/api';
import { alertTime } from '@/features/crisis/format';
import {
  acknowledgeReceivedAlert,
  CRISIS_LABELS,
  fetchReceivedAlert,
  isAbuseSuspected,
} from '@/features/crisis/received';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { goBack } from '@/features/students/StudentHeader';
import { useAsync } from '@/lib/useAsync';

const call = (n: string) => Linking.openURL(`tel:${n}`).catch(() => undefined);

/** 수신자가 바로 할 일. 신고·회의 소집 기능은 백엔드 API가 생기면 붙인다. */
function guidanceFor(code: CrisisCode): string[] {
  if (code === 'C01' || code === 'C02')
    return ['기록자에게 연락해 학생이 혼자 있지 않은지 확인해주세요.', '전문상담교사와 함께 학생을 직접 만나주세요.'];
  if (isAbuseSuspected(code))
    return [
      '아동학대가 의심되면 즉시 112에 신고해야 해요. 교직원은 신고의무자예요.',
      '신고 전에 보호자에게 먼저 알리지 마세요.',
      '학생에게 캐묻지 말고, 기록자가 본 내용을 그대로 확인해주세요.',
    ];
  if (code === 'C06') return ['피해 학생의 안전을 먼저 확인해주세요.', '학교폭력 사안 처리 절차에 따라 접수해주세요.'];
  return ['보호자에게 연락해 학생의 소재를 확인해주세요.', '소재가 확인되지 않으면 112에 신고해주세요.'];
}

/** 받은 위기 알림 상세 + 수신 확인 */
export default function ReceivedAlertScreen() {
  // page: 수신함 목록에서 열었으면 그 항목이 있던 페이지 커서 (첫 페이지면 ''). 푸시·회의에서 열면 없다
  const { alertId, page } = useLocalSearchParams<{ alertId: string; page?: string }>();
  const loaded = useAsync(`received-alert:${alertId}`, () => fetchReceivedAlert(alertId, page), (e) =>
    crisisErrorMessage(e, '알림을 불러오지 못했어요.'),
  );
  const names = useStudentNames(loaded.state === 'ready' ? [loaded.data.student_id] : []);
  const [ackedAt, setAckedAt] = useState<string | null>(null);
  const [acking, setAcking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (loaded.state !== 'ready') {
    return (
      <View style={styles.outer}>
        <SafeAreaView style={[styles.frame, styles.center]}>
          {loaded.state === 'error' ? (
            <>
              <Text style={styles.error}>{loaded.message}</Text>
              <LinkButton label="다시 불러오기" onPress={loaded.reload} />
              <LinkButton label="닫기" onPress={goBack} />
            </>
          ) : (
            <ActivityIndicator color={colors.crisis} />
          )}
        </SafeAreaView>
      </View>
    );
  }

  const a = loaded.data;
  const label = CRISIS_LABELS[a.crisis_code] ?? '위기 신호';
  const name = names[a.student_id] ?? '학생';
  const confirmedAt = ackedAt ?? a.acknowledged_at;
  const emergency = a.crisis_code === 'C01' || a.crisis_code === 'C02' ? '109' : '112';

  const acknowledge = async () => {
    if (acking || confirmedAt) return;
    setAcking(true);
    setError(null);
    try {
      const res = await acknowledgeReceivedAlert(a.id);
      setAckedAt(res.acknowledged_at);
    } catch (e) {
      setError(crisisErrorMessage(e, '확인 처리를 하지 못했어요. 다시 눌러주세요.'));
    } finally {
      setAcking(false);
    }
  };

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['bottom']}>
        <SafeAreaView edges={['top']} style={styles.top}>
          <View style={styles.topBar}>
            <Pressable accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={10} onPress={goBack} style={styles.back}>
              <ChevronLeftIcon color="#fff" />
            </Pressable>
            <Text style={styles.topTitle} accessibilityRole="header">
              위기 알림
            </Text>
          </View>
          <View style={styles.hero}>
            <Text style={styles.code}>
              {a.crisis_code} {label}
            </Text>
            <Text style={styles.heroSub}>
              {name} · {alertTime(a.created_at)}
            </Text>
          </View>
        </SafeAreaView>

        <ScrollView style={styles.flex} contentContainerStyle={styles.body}>
          {a.delivery_stage === 'SECONDARY' && (
            <View style={styles.status}>
              <Text style={styles.statusText}>
                처음 받은 담당자가 10분 동안 확인하지 않아 학교 관리자에게 넘어온 알림이에요.
              </Text>
            </View>
          )}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>기록 내용</Text>
            <Text style={styles.content}>{a.content}</Text>
          </View>

          <View style={[styles.status, confirmedAt && styles.statusDone]}>
            <Text style={[styles.statusText, confirmedAt && styles.statusTextDone]}>
              {confirmedAt ? `${alertTime(confirmedAt)}에 확인했어요` : '아직 확인하지 않았어요. 확인하면 기록자에게 보여요.'}
            </Text>
          </View>

          <Text style={styles.guideTitle}>지금 해주세요</Text>
          {guidanceFor(a.crisis_code).map((g) => (
            <View key={g} style={styles.guideCard}>
              <CheckIcon size={16} color={colors.primary} />
              <Text style={styles.guideText}>{g}</Text>
            </View>
          ))}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${emergency}에 전화하기`}
            onPress={() => call(emergency)}
            style={({ pressed }) => [styles.emergency, pressed && styles.pressed]}
          >
            <AlertIcon />
            <Text style={styles.emergencyLabel}>
              {emergency === '109' ? '자살예방 상담 109 전화' : '112 신고 전화'}
            </Text>
          </Pressable>
        </ScrollView>

        <View style={styles.footer}>
          {error && (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !!confirmedAt || acking }}
            disabled={!!confirmedAt || acking}
            onPress={acknowledge}
            style={({ pressed }) => [
              styles.ack,
              pressed && styles.ackPressed,
              (confirmedAt || acking) && styles.ackOff,
            ]}
          >
            <Text style={styles.ackLabel}>{confirmedAt ? '확인함' : acking ? '확인 중…' : '확인했어요'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  pressed: { opacity: 0.6 },

  top: { backgroundColor: colors.crisis, paddingBottom: 18 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, height: 56, gap: 6 },
  back: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: '#fff', fontSize: 17, fontWeight: '700' },
  hero: { paddingHorizontal: 20, gap: 4 },
  code: { color: '#fff', fontSize: 21, fontWeight: '700' },
  heroSub: { color: '#FBE9E6', fontSize: 13 },

  body: { padding: 16, gap: 10 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 6,
  },
  cardLabel: { fontSize: 12, color: colors.ink3, fontWeight: '600' },
  content: { fontSize: 14.5, lineHeight: 21 },

  status: { backgroundColor: colors.orangeSoft, borderRadius: radius.md, padding: 12 },
  statusDone: { backgroundColor: colors.primarySoft },
  statusText: { fontSize: 13, color: colors.orangeInk, fontWeight: '600' },
  statusTextDone: { color: colors.primaryInk },

  guideTitle: { fontSize: 15, fontWeight: '700', marginTop: 8 },
  guideCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  guideText: { flex: 1, fontSize: 13.5, lineHeight: 20, marginTop: -2 },

  emergency: {
    marginTop: 4,
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.crisisLine,
    backgroundColor: colors.surface,
  },
  emergencyLabel: { fontSize: 14.5, fontWeight: '700', color: colors.crisis },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  ack: { height: 50, borderRadius: radius.lg, backgroundColor: colors.crisis, alignItems: 'center', justifyContent: 'center' },
  ackPressed: { backgroundColor: '#962C22' },
  ackOff: { backgroundColor: colors.disabled },
  ackLabel: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
