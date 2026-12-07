import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { crisisErrorMessage } from '@/features/crisis/api';
import { alertTime } from '@/features/crisis/format';
import {
  CRISIS_LABELS,
  fetchReceivedAlerts,
  fetchUnreadCount,
  isInvalidCursor,
  type ReceivedAlert,
} from '@/features/crisis/received';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { useReloadOnNotification } from '@/features/notifications/push';
import { useAsync } from '@/lib/useAsync';

/** 받은 위기 알림함 (수신자: 교감·전문상담교사·담당교사 등) */
export default function CrisisInboxScreen() {
  const first = useAsync('crisis-inbox', () => fetchReceivedAlerts(), (e) =>
    crisisErrorMessage(e, '받은 알림을 불러오지 못했어요.'),
  );
  // "더 보기"로 붙인 다음 페이지들. 첫 페이지를 다시 불러오면 비운다.
  // pageOf: 항목 ID → 그 항목을 불러온 페이지 커서. 상세가 같은 페이지를 다시 받아 찾는다
  const [more, setMore] = useState<{
    alerts: ReceivedAlert[];
    cursor: string | null;
    pageOf: Record<string, string>;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  // 미확인 수는 불러온 페이지가 아니라 서버 전체 기준
  const unread = useAsync('crisis-inbox:unread', fetchUnreadCount, () => '');

  const { reload } = first;
  const { reload: reloadUnread } = unread;
  const refresh = useCallback(() => {
    setMore(null);
    setMoreError(null);
    reload();
    reloadUnread();
  }, [reload, reloadUnread]);
  // 보고 있는 중에 새 위기 알림이 오면 바로 반영한다
  useReloadOnNotification('crisis_alert', refresh);

  // 상세에서 확인하고 돌아오면 상태가 바뀌어 있으므로 다시 불러온다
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

  const alerts = first.state === 'ready' ? [...first.data.alerts, ...(more?.alerts ?? [])] : [];
  const cursor = more ? more.cursor : first.state === 'ready' ? first.data.next_cursor : null;
  const names = useStudentNames(alerts.map((a) => a.student_id));
  const pending = unread.state === 'ready' ? unread.data : 0;

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const page = await fetchReceivedAlerts(cursor);
      const pageOf = Object.fromEntries(page.alerts.map((a) => [a.id, cursor]));
      setMore((prev) => ({
        alerts: [...(prev?.alerts ?? []), ...page.alerts],
        cursor: page.next_cursor,
        pageOf: { ...prev?.pageOf, ...pageOf },
      }));
    } catch (e) {
      // 직무·권한이 바뀌어 커서가 무효해졌으면 첫 페이지부터 다시 불러온다
      if (isInvalidCursor(e)) refresh();
      else setMoreError(crisisErrorMessage(e, '더 불러오지 못했어요.'));
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader
          title="받은 위기 알림"
          subtitle={first.state === 'ready' && pending > 0 ? `확인하지 않은 알림 ${pending}건` : undefined}
        />
        {first.state === 'ready' ? (
          <ScrollView
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl
                refreshing={first.refreshing}
                onRefresh={refresh}
                tintColor={colors.crisis}
                colors={[colors.crisis]}
              />
            }
          >
            {alerts.length === 0 ? (
              <Text style={styles.empty}>받은 위기 알림이 없어요.</Text>
            ) : (
              alerts.map((a) => (
                <AlertRow key={a.id} alert={a} name={names[a.student_id]} page={more?.pageOf[a.id] ?? ''} />
              ))
            )}
            {cursor &&
              (loadingMore ? (
                <ActivityIndicator style={styles.more} color={colors.crisis} />
              ) : (
                <View style={styles.more}>
                  {moreError && <Text style={styles.error}>{moreError}</Text>}
                  <LinkButton label="더 보기" onPress={loadMore} />
                </View>
              ))}
          </ScrollView>
        ) : (
          <View style={styles.center}>
            {first.state === 'error' ? (
              <>
                <Text style={styles.error}>{first.message}</Text>
                <LinkButton label="다시 불러오기" onPress={refresh} />
              </>
            ) : (
              <ActivityIndicator color={colors.crisis} />
            )}
          </View>
        )}
      </SafeAreaView>
    </View>
  );
}

function AlertRow({ alert, name, page }: { alert: ReceivedAlert; name?: string; page: string }) {
  const done = !!alert.acknowledged_at;
  const label = CRISIS_LABELS[alert.crisis_code] ?? '위기 신호';
  const time = alertTime(alert.created_at);
  const secondary = alert.delivery_stage === 'SECONDARY';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${label} ${alert.crisis_code}, ${name ?? '학생'}, ${time}${secondary ? ', 미확인으로 넘어온 알림' : ''}, ${done ? '확인함' : '확인 대기'}`}
      onPress={() => router.push({ pathname: '/crisis/inbox/[alertId]', params: { alertId: alert.id, page } })}
      style={({ pressed }) => [styles.row, !done && styles.rowPending, pressed && styles.pressed]}
    >
      {!done && <View style={styles.dot} />}
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {alert.crisis_code} {label}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {name ?? '학생'} · {time}
          {secondary && ' · 미확인으로 넘어옴'}
        </Text>
      </View>
      <View style={[styles.badge, done && styles.badgeDone]}>
        <Text style={[styles.badgeText, done && styles.badgeTextDone]}>{done ? '확인함' : '확인 대기'}</Text>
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
  empty: { fontSize: 14, color: colors.ink3, textAlign: 'center', marginTop: 48 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  more: { alignItems: 'center', paddingVertical: 8, gap: 4 },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },
  rowPending: { borderColor: colors.crisisBorder, backgroundColor: '#FFF9F8' },
  pressed: { opacity: 0.6 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.crisis },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowSub: { fontSize: 12.5, color: colors.ink2, marginTop: 3 },

  badge: { backgroundColor: colors.orangeSoft, borderRadius: radius.pill, paddingHorizontal: 9, paddingVertical: 4 },
  badgeDone: { backgroundColor: colors.primarySoft },
  badgeText: { fontSize: 11.5, color: colors.orangeInk, fontWeight: '600' },
  badgeTextDone: { color: colors.primaryInk },
});
