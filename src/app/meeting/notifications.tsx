import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH } from '@/constants/theme';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { meetingErrorMessage } from '@/features/meetings/api';
import { meetingTime } from '@/features/meetings/format';
import {
  ackMeetingNotification,
  ackMeetingReviewSignal,
  fetchMeetingNotifications,
  fetchMeetingReviewSignals,
  noticeKindLabel,
  type MeetingNotification,
  type MeetingReviewSignal,
} from '@/features/meetings/notifications';
import { useReloadOnNotification } from '@/features/notifications/push';
import { observationCodeLabels } from '@/features/observation/api';
import { useAsync } from '@/lib/useAsync';

/**
 * 회의 알림함: 회의 소집, 일정 변경, 취소, 철회 알림과 "소집 검토" 알림.
 * 누르면 확인 처리하고 회의 상세(소집 알림) 또는 학생 지원 기록(검토 알림)으로 간다.
 */
export default function MeetingNotificationsScreen() {
  const loaded = useAsync(
    'meeting-notifications',
    async () => {
      // 소집 검토는 상담 직무 등 일부만 받는다. 권한이 없어 실패하면 빈 목록으로 본다
      const [notices, reviews] = await Promise.all([
        fetchMeetingNotifications(),
        fetchMeetingReviewSignals().catch(() => ({ signals: [], next_cursor: null })),
      ]);
      const labels = await observationCodeLabels([...new Set(reviews.signals.map((s) => s.item_code))]);
      return { notices: notices.notifications, reviews: reviews.signals, labels };
    },
    (e) => meetingErrorMessage(e, '회의 알림을 불러오지 못했어요.'),
  );
  const { reload } = loaded;
  useReloadOnNotification('meeting_convocation', reload);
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

  // 누른 알림은 서버 응답을 기다리지 않고 바로 확인한 것으로 보여준다
  const [acked, setAcked] = useState<Set<string>>(() => new Set());
  const markAcked = (id: string) => setAcked((s) => new Set(s).add(id));

  const data = loaded.state === 'ready' ? loaded.data : null;
  const names = useStudentNames(data?.reviews.map((r) => r.student_id) ?? []);

  const openNotice = (n: MeetingNotification) => {
    if (!n.acknowledged_at && !acked.has(n.id)) {
      markAcked(n.id);
      ackMeetingNotification(n.id).catch(() => undefined);
    }
    router.push({ pathname: '/meeting/[convocationId]', params: { convocationId: n.meeting_id } });
  };

  const openReview = (r: MeetingReviewSignal) => {
    if (!r.acknowledged_at && !acked.has(r.id)) {
      markAcked(r.id);
      ackMeetingReviewSignal(r.id).catch(() => undefined);
    }
    router.push({ pathname: '/support/[studentId]', params: { studentId: r.student_id, name: names[r.student_id] ?? '' } });
  };

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader title="회의 알림" />
        {data ? (
          <ScrollView
            contentContainerStyle={styles.body}
            refreshControl={
              <RefreshControl
                refreshing={loaded.state === 'ready' && loaded.refreshing}
                onRefresh={reload}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {data.reviews.length > 0 && (
              <View style={styles.section}>
                <Text style={styles.sectionTitle} accessibilityRole="header">
                  회의 소집 검토
                </Text>
                <Text style={styles.sectionDesc}>
                  여러 선생님이 같은 모습을 기록한 학생이에요. 회의가 필요한지 살펴봐 주세요.
                </Text>
                {data.reviews.map((r) => (
                  <ReviewRow
                    key={r.id}
                    item={r}
                    name={names[r.student_id]}
                    label={data.labels[r.item_code] ?? r.item_code}
                    unread={!r.acknowledged_at && !acked.has(r.id)}
                    onPress={() => openReview(r)}
                  />
                ))}
              </View>
            )}

            <View style={styles.section}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                소집 알림
              </Text>
              {data.notices.length === 0 ? (
                <Text style={styles.empty}>받은 회의 알림이 없어요.</Text>
              ) : (
                data.notices.map((n) => (
                  <NoticeRow
                    key={n.id}
                    item={n}
                    unread={!n.acknowledged_at && !acked.has(n.id)}
                    onPress={() => openNotice(n)}
                  />
                ))
              )}
            </View>
          </ScrollView>
        ) : (
          <View style={styles.center}>
            {loaded.state === 'error' ? (
              <>
                <Text style={styles.error}>{loaded.message}</Text>
                <LinkButton label="다시 불러오기" onPress={reload} />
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

function NoticeRow({ item, unread, onPress }: { item: MeetingNotification; unread: boolean; onPress: () => void }) {
  const kind = noticeKindLabel(item);
  // 뒤에 다시 바뀐 일정이거나 철회된 알림은 흐리게
  const stale = item.withdrawn || !item.current;
  const time = meetingTime(item.starts_at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? '확인하지 않은 알림, ' : ''}${kind}, ${time}, ${item.location}${stale ? ', 지난 안내' : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, unread && styles.rowUnread, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <View style={styles.kindRow}>
          <Text style={[styles.kind, stale && styles.muted]}>{kind}</Text>
          {stale && <Text style={styles.staleTag}>지난 안내</Text>}
        </View>
        <Text style={[styles.rowTitle, stale && styles.muted]} numberOfLines={1}>
          {time}
        </Text>
        {!!item.location && (
          <Text style={styles.rowSub} numberOfLines={1}>
            {item.location}
          </Text>
        )}
      </View>
      {unread && <View style={styles.dot} />}
      <ChevronRightIcon />
    </Pressable>
  );
}

function ReviewRow({
  item,
  name,
  label,
  unread,
  onPress,
}: {
  item: MeetingReviewSignal;
  name?: string;
  label: string;
  unread: boolean;
  onPress: () => void;
}) {
  const convoked = item.state === 'CONVOKED';
  const summary = `최근 ${item.window_days}일 동안 선생님 ${item.author_count}명이 ${item.record_count}번 기록`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? '확인하지 않은 알림, ' : ''}${name ?? '학생'}, ${label}, ${summary}, ${convoked ? '회의 잡힘' : '검토 필요'}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, unread && styles.rowUnread, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <View style={styles.kindRow}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {name ?? '학생'}
          </Text>
          <View style={[styles.tag, convoked ? styles.tagMuted : styles.tagBlue]}>
            <Text style={[styles.tagText, convoked ? styles.tagTextMuted : styles.tagTextBlue]}>
              {convoked ? '회의 잡힘' : '검토 필요'}
            </Text>
          </View>
        </View>
        <Text style={styles.kind}>{label}</Text>
        <Text style={styles.rowSub}>{summary}</Text>
      </View>
      {unread && <View style={styles.dot} />}
      <ChevronRightIcon />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  body: { padding: 16, paddingBottom: 32, gap: 24, flexGrow: 1 },
  section: { gap: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionDesc: { fontSize: 12.5, lineHeight: 18, color: colors.ink2, marginTop: -4 },
  empty: { fontSize: 13.5, color: colors.ink3, marginTop: 8 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderRadius: 12,
  },
  rowUnread: { backgroundColor: colors.blueSoft },
  pressed: { opacity: 0.6 },
  kindRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kind: { fontSize: 12.5, fontWeight: '700', color: colors.blue },
  muted: { color: colors.ink3 },
  staleTag: { fontSize: 11.5, color: colors.ink3 },
  rowTitle: { fontSize: 15, fontWeight: '700', color: colors.ink, marginTop: 2 },
  rowSub: { fontSize: 12.5, color: colors.ink2, marginTop: 3 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.blue },

  tag: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  tagBlue: { backgroundColor: colors.surface },
  tagMuted: { backgroundColor: colors.bg },
  tagText: { fontSize: 11.5, fontWeight: '700' },
  tagTextBlue: { color: colors.blue },
  tagTextMuted: { color: colors.ink2 },
});
