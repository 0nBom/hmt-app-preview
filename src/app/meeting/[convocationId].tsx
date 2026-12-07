import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { fetchConvocation, isUpcoming, meetingErrorMessage } from '@/features/meetings/api';
import { attendanceLabel, meetingTime } from '@/features/meetings/format';
import { useReloadOnNotification } from '@/features/notifications/push';
import { goBack } from '@/features/students/StudentHeader';
import { useAsync } from '@/lib/useAsync';

/** 회의 소집 상세. 푸시 알림(meeting_convocation)을 누르면 여기로 온다 */
export default function ConvocationScreen() {
  const { convocationId } = useLocalSearchParams<{ convocationId: string }>();
  const loaded = useAsync(`meeting-convocation:${convocationId}`, () => fetchConvocation(convocationId), (e) =>
    meetingErrorMessage(e, '회의 소집을 불러오지 못했어요.'),
  );
  // 보고 있는 중에 일정 변경·취소 알림이 오면 다시 불러온다
  useReloadOnNotification('meeting_convocation', loaded.reload);
  const names = useStudentNames(loaded.state === 'ready' ? [loaded.data.student_id] : []);

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader title="회의 소집" />
        {loaded.state === 'ready' ? (
          <Detail c={loaded.data} name={names[loaded.data.student_id]} />
        ) : (
          <View style={styles.center}>
            {loaded.state === 'error' ? (
              <>
                <Text style={styles.error}>{loaded.message}</Text>
                <LinkButton label="다시 불러오기" onPress={loaded.reload} />
                <LinkButton label="닫기" onPress={goBack} />
              </>
            ) : (
              <ActivityIndicator color={colors.primary} />
            )}
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

function Detail({ c, name }: { c: Awaited<ReturnType<typeof fetchConvocation>>; name?: string }) {
  const cancelled = c.state === 'CANCELLED';
  const past = !cancelled && !isUpcoming(c);

  return (
    <ScrollView contentContainerStyle={styles.body}>
      {(cancelled || past) && (
        <View style={[styles.banner, cancelled && styles.bannerCancelled]} accessibilityRole="alert">
          <Text style={[styles.bannerText, cancelled && styles.bannerTextCancelled]}>
            {cancelled ? '취소된 회의예요.' : '이미 지난 회의예요.'}
          </Text>
        </View>
      )}

      <Text style={[styles.title, cancelled && styles.struck]} accessibilityRole="header">
        {c.title}
      </Text>
      <Text style={styles.student}>{name ?? '학생'}</Text>

      <View style={styles.card}>
        <Field label="일시" value={meetingTime(c.scheduled_at)} strong />
        <Field label="장소" value={c.location} />
        <Field label="참석" value={attendanceLabel(c)} />
      </View>

      <View style={styles.card}>
        <Text style={styles.label}>안건</Text>
        <Text style={styles.agenda}>{c.agenda}</Text>
      </View>

      {c.crisis_alert_id && (
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.push({ pathname: '/crisis/inbox/[alertId]', params: { alertId: c.crisis_alert_id! } })
          }
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Text style={styles.linkText}>관련 위기 알림 보기</Text>
          <ChevronRightIcon />
        </Pressable>
      )}
    </ScrollView>
  );
}

function Field({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Text style={[styles.value, strong && styles.valueStrong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  pressed: { opacity: 0.6 },

  body: { padding: 16, gap: 10 },
  banner: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: 12 },
  bannerCancelled: { backgroundColor: colors.crisisSoft, borderColor: colors.crisisBorder },
  bannerText: { fontSize: 13, fontWeight: '600', color: colors.ink2 },
  bannerTextCancelled: { color: colors.crisis },

  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, marginTop: 4 },
  struck: { textDecorationLine: 'line-through', color: colors.ink3 },
  student: { fontSize: 14, color: colors.ink2, marginBottom: 4 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 12,
  },
  field: { flexDirection: 'row', gap: 12 },
  label: { width: 36, fontSize: 12.5, color: colors.ink3, fontWeight: '600', marginTop: 1 },
  value: { flex: 1, fontSize: 14.5, lineHeight: 20 },
  valueStrong: { fontWeight: '700' },
  agenda: { fontSize: 14.5, lineHeight: 21 },

  link: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 50,
    paddingHorizontal: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  linkText: { flex: 1, fontSize: 14.5, fontWeight: '600' },
});
