import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { LinkButton } from '@/components/Button';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { fetchMyConvocations, isUpcoming, meetingErrorMessage, type Convocation } from '@/features/meetings/api';
import { meetingTime } from '@/features/meetings/format';
import { useReloadOnNotification } from '@/features/notifications/push';
import { useAsync } from '@/lib/useAsync';

/** 내가 참석 대상인 회의 소집 목록 */
export default function MeetingListScreen() {
  const list = useAsync('meeting-convocations', () => fetchMyConvocations(), (e) =>
    meetingErrorMessage(e, '회의 소집을 불러오지 못했어요.'),
  );
  const { reload } = list;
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

  const items = list.state === 'ready' ? list.data.convocations : [];
  const names = useStudentNames(items.map((c) => c.student_id));
  const upcoming = items.filter((c) => isUpcoming(c)).length;

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader
          title="회의 소집"
          subtitle={upcoming > 0 ? `다가오는 회의 ${upcoming}건` : undefined}
          right={<LinkButton label="알림" onPress={() => router.push('/meeting/notifications')} />}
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
            {items.length === 0 ? (
              <Text style={styles.empty}>소집된 회의가 없어요.</Text>
            ) : (
              items.map((c) => <Row key={c.id} item={c} name={names[c.student_id]} />)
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
  badgeMuted: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.line },
  badgeText: { fontSize: 11.5, color: colors.primaryInk, fontWeight: '600' },
  badgeTextMuted: { color: colors.ink3 },
});
