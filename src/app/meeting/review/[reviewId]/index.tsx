import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { Button, LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { reviewTime } from '@/features/meetings/format';
import {
  acknowledgeReviewSignal,
  fetchReviewSignal,
  reviewErrorMessage,
  type ReviewSignal,
} from '@/features/meetings/review';
import { useReloadOnNotification } from '@/features/notifications/push';
import { useObservationCatalog } from '@/features/observation/useObservationCatalog';
import { goBack } from '@/features/students/StudentHeader';
import { useAsync } from '@/lib/useAsync';

/**
 * 소집 검토 요청 상세. 근거(누적 관찰 수치)를 보여주고
 * 수신 확인과 실제 회의 소집을 따로 처리한다. 보기만 해서는 확인 처리되지 않는다.
 */
export default function ReviewScreen() {
  const { reviewId } = useLocalSearchParams<{ reviewId: string }>();
  const loaded = useAsync(`meeting-review:${reviewId}`, () => fetchReviewSignal(reviewId), (e) =>
    reviewErrorMessage(e, '소집 검토 요청을 불러오지 못했어요.'),
  );
  const { reload } = loaded;
  useReloadOnNotification('meeting_convocation', reload);

  // 소집 화면에서 돌아오면 상태(소집함)를 다시 받는다
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reload();
    }, [reload]),
  );

  const names = useStudentNames(loaded.state === 'ready' ? [loaded.data.student_id] : []);

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader title="소집 검토 요청" />
        {loaded.state === 'ready' ? (
          <Detail key={loaded.data.id} s={loaded.data} name={names[loaded.data.student_id]} />
        ) : (
          <View style={styles.center}>
            {loaded.state === 'error' ? (
              <>
                <Text style={styles.error}>{loaded.message}</Text>
                <LinkButton label="다시 불러오기" onPress={reload} />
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

function Detail({ s, name }: { s: ReviewSignal; name?: string }) {
  const catalog = useObservationCatalog();
  const item = catalog.state === 'ready' ? catalog.data.codes.find((c) => c.code === s.item_code) : undefined;
  const [ackedAt, setAckedAt] = useState<string | null>(null);
  const [acking, setAcking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmedAt = ackedAt ?? s.acknowledged_at;
  const convoked = s.state === 'CONVOKED';

  const acknowledge = async () => {
    if (acking || confirmedAt) return;
    setAcking(true);
    setError(null);
    try {
      const res = await acknowledgeReviewSignal(s.id);
      setAckedAt(res.acknowledged_at);
    } catch (e) {
      setError(reviewErrorMessage(e, '확인 처리를 하지 못했어요. 다시 눌러주세요.'));
    } finally {
      setAcking(false);
    }
  };

  return (
    <>
      <ScrollView style={styles.flex} contentContainerStyle={styles.body}>
        <Text style={styles.title} accessibilityRole="header">
          {name ?? '학생'} 회의 소집 검토
        </Text>
        <Text style={styles.sub}>{reviewTime(s.created_at)}에 요청됨</Text>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>요청 근거</Text>
          <Text style={styles.lead}>
            최근 {s.window_days}일 동안 선생님 {s.author_count}명이 같은 모습을 {s.record_count}번 관찰했어요.
          </Text>
          <Field label="관찰 항목" value={item ? `${item.label} (${s.item_code})` : s.item_code} />
          {item?.example ? <Field label="예시" value={item.example} /> : null}
          <Field label="기록" value={`${s.record_count}건`} hint={`기준 ${s.threshold}건 이상`} />
          <Field label="관찰 교사" value={`${s.author_count}명`} hint={`기준 ${s.min_authors}명 이상`} />
          <Field label="기간" value={`최근 ${s.window_days}일`} />
        </View>

        <Text style={styles.note}>
          누적 기준을 넘어 자동으로 만들어진 요청이에요. 아직 회의가 잡힌 건 아니에요. 회의를 열려면 일시·장소·참석자를 정해 소집해주세요.
        </Text>

        <View style={[styles.status, confirmedAt && styles.statusDone]}>
          <Text style={[styles.statusText, confirmedAt && styles.statusTextDone]}>
            {confirmedAt ? `${reviewTime(confirmedAt)}에 수신 확인했어요` : '아직 수신 확인하지 않았어요.'}
          </Text>
        </View>

        {convoked && (
          <View style={[styles.status, styles.statusDone]}>
            <Text style={[styles.statusText, styles.statusTextDone]}>이 요청으로 회의를 소집했어요.</Text>
          </View>
        )}
        {convoked && s.meeting_id && (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({ pathname: '/meeting/[convocationId]', params: { convocationId: s.meeting_id! } })
            }
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>소집한 회의 보기</Text>
            <ChevronRightIcon />
          </Pressable>
        )}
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
          style={({ pressed }) => [styles.ack, pressed && styles.pressed, (confirmedAt || acking) && styles.ackOff]}
        >
          <Text style={[styles.ackLabel, (confirmedAt || acking) && styles.ackLabelOff]}>
            {confirmedAt ? '수신 확인함' : acking ? '확인 중…' : '수신 확인'}
          </Text>
        </Pressable>
        {!convoked && (
          <Button
            label="회의 소집하기"
            onPress={() =>
              router.push({ pathname: '/meeting/review/[reviewId]/convene', params: { reviewId: s.id } })
            }
          />
        )}
      </View>
    </>
  );
}

function Field({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value}>
        {value}
        {hint ? <Text style={styles.hint}>{`  ${hint}`}</Text> : null}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  pressed: { opacity: 0.6 },

  body: { padding: 16, gap: 10 },
  title: { fontSize: 20, fontWeight: '700', letterSpacing: -0.4, marginTop: 4 },
  sub: { fontSize: 13, color: colors.ink2, marginBottom: 4 },

  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 14,
    gap: 10,
  },
  cardLabel: { fontSize: 12, color: colors.ink3, fontWeight: '600' },
  lead: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  field: { flexDirection: 'row', gap: 12 },
  label: { width: 64, fontSize: 12.5, color: colors.ink3, fontWeight: '600', marginTop: 1 },
  value: { flex: 1, fontSize: 14.5, lineHeight: 20 },
  hint: { fontSize: 12.5, color: colors.ink3 },
  note: { fontSize: 13, lineHeight: 19, color: colors.ink2, paddingHorizontal: 2 },

  status: { backgroundColor: colors.orangeSoft, borderRadius: radius.md, padding: 12 },
  statusDone: { backgroundColor: colors.primarySoft },
  statusText: { fontSize: 13, color: colors.orangeInk, fontWeight: '600' },
  statusTextDone: { color: colors.primaryInk },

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

  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  ack: {
    height: 50,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
  },
  ackOff: { borderColor: colors.line },
  ackLabel: { fontSize: 15, fontWeight: '700', color: colors.primary },
  ackLabelOff: { color: colors.ink3 },
});
