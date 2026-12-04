import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import {
  fetchConvocationsFrom,
  isUpcoming,
  meetingErrorMessage,
  splitConvocations,
  type Convocation,
  type ConvocationPage,
} from '@/features/meetings/api';
import { meetingTime, reviewTime } from '@/features/meetings/format';
import { fetchReviewSignals, type ReviewSignal } from '@/features/meetings/review';
import { useReloadOnNotification } from '@/features/notifications/push';
import { useAsync } from '@/lib/useAsync';

/**
 * 회의 소집 목록. 푸시(meeting_convocation)를 누르면 여기로 온다.
 * 소집 검토 푸시도 같은 type 으로 오므로, 학교 관리자에게는 위쪽에 소집 검토 요청을 함께 보여준다.
 */
export default function MeetingListScreen() {
  const list = useAsync('meeting-convocations', () => fetchConvocationsFrom(), (e) =>
    meetingErrorMessage(e, '회의 소집을 불러오지 못했어요.'),
  );
  // 한 번에 다 못 받은 이후 일정. 새로고침하면 처음부터 다시 받으므로 비운다
  const [more, setMore] = useState<ConvocationPage | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  // 관리자가 아니면 null(칸 숨김). 불러오지 못해도 회의 목록은 그대로 보여준다.
  const reviews = useAsync('meeting-review-signals', () => fetchReviewSignals(), () => '');
  const reloadList = list.reload;
  const reloadReviews = reviews.reload;
  const reload = useCallback(() => {
    setMore(null);
    setMoreError(null);
    reloadList();
    reloadReviews();
  }, [reloadList, reloadReviews]);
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

  const items = list.state === 'ready' ? [...list.data.convocations, ...(more?.convocations ?? [])] : [];
  const cursor = more ? more.next_cursor : list.state === 'ready' ? list.data.next_cursor : null;
  const { upcoming: upcomingItems, rest } = splitConvocations(items);

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchConvocationsFrom(cursor);
      setMore((prev) => ({
        convocations: [...(prev?.convocations ?? []), ...page.convocations],
        next_cursor: page.next_cursor,
      }));
    } catch (e) {
      setMoreError(meetingErrorMessage(e, '이후 일정을 불러오지 못했어요.'));
    } finally {
      setLoadingMore(false);
    }
  };
  const signals = reviews.state === 'ready' ? (reviews.data ?? []) : [];
  // 소집까지 끝난 건은 회의 목록에 나오므로, 아직 처리할 건(미소집)만 위에 둔다
  const openSignals = signals.filter((s) => s.state === 'OPEN');
  const names = useStudentNames([...items.map((c) => c.student_id), ...openSignals.map((s) => s.student_id)]);
  const upcoming = upcomingItems.length;

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader
          title="회의 소집"
          subtitle={
            [openSignals.length > 0 && `검토 요청 ${openSignals.length}건`, upcoming > 0 && `다가오는 회의 ${upcoming}건`]
              .filter(Boolean)
              .join(' · ') || undefined
          }
        />
        {list.state === 'ready' ? (
          <ScrollView
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl
                refreshing={list.refreshing}
                onRefresh={reload}
                tintColor={colors.primary}
                colors={[colors.primary]}
              />
            }
          >
            {openSignals.length > 0 && (
              <>
                <Text style={styles.section} accessibilityRole="header">
                  소집 검토 요청
                </Text>
                {openSignals.map((s) => (
                  <ReviewRow key={s.id} item={s} name={names[s.student_id]} />
                ))}
                {items.length > 0 && (
                  <Text style={styles.section} accessibilityRole="header">
                    소집된 회의
                  </Text>
                )}
              </>
            )}
            {items.length === 0
              ? openSignals.length === 0 && <Text style={styles.empty}>소집된 회의가 없어요.</Text>
              : upcomingItems.map((c) => <Row key={c.id} item={c} name={names[c.student_id]} />)}
            {cursor && (
              // 서버가 오래된 일정부터 주므로, 남은 페이지에는 더 나중 일정이 있다
              <View style={styles.more}>
                {moreError && <Text style={styles.error}>{moreError}</Text>}
                {loadingMore ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <LinkButton label="이후 일정 더 불러오기" onPress={loadMore} />
                )}
              </View>
            )}
            {rest.length > 0 && (
              <>
                {upcomingItems.length > 0 && (
                  <Text style={styles.section} accessibilityRole="header">
                    지난·취소된 회의
                  </Text>
                )}
                {rest.map((c) => (
                  <Row key={c.id} item={c} name={names[c.student_id]} />
                ))}
              </>
            )}
          </ScrollView>
        ) : (
          <View style={styles.center}>
            {list.state === 'error' ? (
              <>
                <Text style={styles.error}>{list.message}</Text>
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

function ReviewRow({ item, name }: { item: ReviewSignal; name?: string }) {
  const unread = !item.acknowledged_at;
  const summary = `${item.window_days}일 동안 교사 ${item.author_count}명이 ${item.record_count}번 관찰`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`소집 검토 요청, ${name ?? '학생'}, ${summary}, ${unread ? '확인 전' : '확인함'}`}
      onPress={() => router.push({ pathname: '/meeting/review/[reviewId]', params: { reviewId: item.id } })}
      style={({ pressed }) => [styles.row, styles.reviewRow, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {name ?? '학생'} 회의 소집 검토
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {summary}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {reviewTime(item.created_at)} 요청
        </Text>
      </View>
      <View style={[styles.badge, unread ? styles.badgeReview : styles.badgeMuted]}>
        <Text style={[styles.badgeText, unread ? styles.badgeTextReview : styles.badgeTextMuted]}>
          {unread ? '확인 전' : '소집 전'}
        </Text>
      </View>
      <ChevronRightIcon />
    </Pressable>
  );
}

function Row({ item, name }: { item: Convocation; name?: string }) {
  const cancelled = item.state === 'CANCELLED';
  const past = !cancelled && !isUpcoming(item);
  const status = cancelled ? '취소됨' : past ? '지난 회의' : '예정';
  const time = meetingTime(item.scheduled_at);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.title}, ${name ?? '학생'}, ${time}, ${item.location}, ${status}`}
      onPress={() => router.push({ pathname: '/meeting/[convocationId]', params: { convocationId: item.id } })}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, cancelled && styles.struck]} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {name ?? '학생'} · {time}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {item.location}
        </Text>
      </View>
      <View style={[styles.badge, (cancelled || past) && styles.badgeMuted]}>
        <Text style={[styles.badgeText, (cancelled || past) && styles.badgeTextMuted]}>{status}</Text>
      </View>
      <ChevronRightIcon />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  list: { padding: 16, gap: 10, flexGrow: 1 },
  section: { fontSize: 13, fontWeight: '700', color: colors.ink2, marginTop: 4 },
  more: { alignItems: 'center', gap: 6, paddingVertical: 4 },
  reviewRow: { borderColor: colors.orangeSoft, borderWidth: 1.5 },
  empty: { fontSize: 14, color: colors.ink3, textAlign: 'center', marginTop: 48 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 72,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  pressed: { opacity: 0.6 },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  struck: { textDecorationLine: 'line-through', color: colors.ink3 },
  rowSub: { fontSize: 12.5, color: colors.ink2, marginTop: 3 },

  badge: { backgroundColor: colors.primarySoft, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  badgeReview: { backgroundColor: colors.orangeSoft },
  badgeTextReview: { color: colors.orangeInk },
  badgeMuted: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  badgeText: { fontSize: 11.5, color: colors.primaryInk, fontWeight: '600' },
  badgeTextMuted: { color: colors.ink3 },
});
