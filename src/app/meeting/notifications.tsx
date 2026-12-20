import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState, type ReactNode } from 'react';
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
  isReviewNotAllowed,
  noticeKindLabel,
  reviewStateLabel,
  type MeetingNotification,
  type MeetingReviewSignal,
} from '@/features/meetings/notifications';
import { useCursorList, type CursorPage } from '@/features/meetings/useCursorList';
import { useReloadOnNotification } from '@/features/notifications/push';
import { observationCodeLabels } from '@/features/observation/api';

type ReviewItem = MeetingReviewSignal & { label: string };

async function fetchNoticePage(cursor?: string): Promise<CursorPage<MeetingNotification>> {
  const page = await fetchMeetingNotifications(cursor);
  return { items: page.notifications, next_cursor: page.next_cursor };
}

async function fetchReviewPage(cursor?: string): Promise<CursorPage<ReviewItem>> {
  const page = await fetchMeetingReviewSignals(cursor);
  // 항목 이름을 못 받아도 목록은 보여준다
  const labels = await observationCodeLabels([...new Set(page.signals.map((s) => s.item_code))]).catch(
    (): Record<string, string> => ({}),
  );
  return {
    items: page.signals.map((s) => ({
      ...s,
      label: labels[s.item_code] ?? (s.item_code === 'ALL' ? '여러 어려움 영역' : s.item_code),
    })),
    next_cursor: page.next_cursor,
  };
}

/**
 * 회의 알림함: 회의 소집, 일정 변경, 취소, 철회 알림과 "소집 검토" 알림.
 * 두 목록은 따로 불러오고 따로 실패한다. 각각 "더 보기"로 다음 페이지를 이어 받는다.
 * 누르면 확인 처리하고 회의 상세(소집 알림) 또는 학생 지원 기록(검토 알림)으로 간다.
 */
export default function MeetingNotificationsScreen() {
  const notices = useCursorList(
    'meeting-notifications',
    fetchNoticePage,
    (e) => meetingErrorMessage(e, '회의 알림을 불러오지 못했어요.'),
    (e) => meetingErrorMessage(e, '다음 알림을 불러오지 못했어요.'),
  );
  const reviews = useCursorList(
    'meeting-review-signals',
    fetchReviewPage,
    (e) => meetingErrorMessage(e, '소집 검토 알림을 불러오지 못했어요.'),
    (e) => meetingErrorMessage(e, '다음 검토 알림을 불러오지 못했어요.'),
  );
  // 소집 검토를 받을 직무가 아니면(403) 오류 대신 목록을 숨긴다
  const reviewHidden = reviews.first.state === 'error' && isReviewNotAllowed(reviews.first.error);

  const { refresh: refreshNotices } = notices;
  const { refresh: refreshReviews } = reviews;
  const refresh = useCallback(() => {
    refreshNotices();
    refreshReviews();
  }, [refreshNotices, refreshReviews]);
  useReloadOnNotification('meeting_convocation', refresh);
  // 회의 상세·학생 기록을 보고 돌아오면 서버 상태로 다시 맞춘다
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      refresh();
    }, [refresh]),
  );

  // 누른 알림은 서버 응답을 기다리지 않고 확인한 것으로 보여준다. 확인 처리에 실패하면 되돌린다
  const [acked, setAcked] = useState<ReadonlySet<string>>(() => new Set());
  const ack = (id: string, send: (id: string) => Promise<unknown>) => {
    setAcked((s) => new Set(s).add(id));
    send(id).catch(() =>
      setAcked((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      }),
    );
  };
  const isUnread = (item: { id: string; acknowledged_at: string | null }) =>
    !item.acknowledged_at && !acked.has(item.id);

  const names = useStudentNames(reviews.items.map((r) => r.student_id));

  const openNotice = (n: MeetingNotification) => {
    if (isUnread(n)) ack(n.id, ackMeetingNotification);
    router.push({ pathname: '/meeting/[convocationId]', params: { convocationId: n.meeting_id } });
  };

  const openReview = (r: ReviewItem) => {
    if (isUnread(r)) ack(r.id, ackMeetingReviewSignal);
    router.push({ pathname: '/support/[studentId]', params: { studentId: r.student_id, name: names[r.student_id] ?? '' } });
  };

  const refreshing =
    (notices.first.state === 'ready' && notices.first.refreshing) ||
    (reviews.first.state === 'ready' && reviews.first.refreshing);

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader title="회의 알림" />
        <ScrollView
          contentContainerStyle={styles.body}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {!reviewHidden && reviews.first.state !== 'loading' && reviews.first.state !== 'idle' && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle} accessibilityRole="header">
                회의 소집 검토
              </Text>
              <Text style={styles.sectionDesc}>
                같은 모습이 여러 번 기록된 학생이에요. 회의가 필요한지 살펴봐 주세요.
              </Text>
              <ListBody
                list={reviews}
                empty="검토할 학생이 없어요."
                render={(r) => (
                  <ReviewRow
                    key={r.id}
                    item={r}
                    name={names[r.student_id]}
                    unread={isUnread(r)}
                    onPress={() => openReview(r)}
                  />
                )}
              />
            </View>
          )}

          <View style={styles.section}>
            <Text style={styles.sectionTitle} accessibilityRole="header">
              소집 알림
            </Text>
            <ListBody
              list={notices}
              empty="받은 회의 알림이 없어요."
              render={(n) => <NoticeRow key={n.id} item={n} unread={isUnread(n)} onPress={() => openNotice(n)} />}
            />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

/** 한 목록의 불러오는 중·실패·빈 목록·항목과 "더 보기" */
function ListBody<T extends { id: string }>({
  list,
  empty,
  render,
}: {
  list: ReturnType<typeof useCursorList<T>>;
  empty: string;
  render: (item: T) => ReactNode;
}) {
  const { first } = list;
  if (first.state === 'error') {
    return (
      <View style={styles.notice}>
        <Text style={styles.error}>{first.message}</Text>
        <LinkButton label="다시 시도" onPress={list.refresh} />
      </View>
    );
  }
  if (first.state !== 'ready') return <ActivityIndicator style={styles.loading} color={colors.primary} />;
  return (
    <>
      {list.items.length === 0 ? <Text style={styles.empty}>{empty}</Text> : list.items.map(render)}
      {list.hasMore && (
        <View style={styles.notice}>
          {list.loadingMore ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <>
              {list.moreError && <Text style={styles.error}>{list.moreError}</Text>}
              <LinkButton label={list.moreError ? '다시 시도' : '더 보기'} onPress={list.loadMore} />
            </>
          )}
        </View>
      )}
    </>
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
  unread,
  onPress,
}: {
  item: ReviewItem;
  name?: string;
  unread: boolean;
  onPress: () => void;
}) {
  const state = reviewStateLabel(item.state);
  const summary = `최근 ${item.window_days}일 동안 선생님 ${item.author_count}명이 ${item.record_count}번 기록`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${unread ? '확인하지 않은 알림, ' : ''}${name ?? '학생'}, ${item.label}, ${summary}${state ? `, ${state.text}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, unread && styles.rowUnread, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <View style={styles.kindRow}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {name ?? '학생'}
          </Text>
          {state && (
            <View style={[styles.tag, state.open ? styles.tagBlue : styles.tagMuted]}>
              <Text style={[styles.tagText, state.open ? styles.tagTextBlue : styles.tagTextMuted]}>{state.text}</Text>
            </View>
          )}
        </View>
        <Text style={styles.kind}>{item.label}</Text>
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
  notice: { alignItems: 'center', gap: 8, paddingVertical: 12 },
  loading: { paddingVertical: 16 },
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
