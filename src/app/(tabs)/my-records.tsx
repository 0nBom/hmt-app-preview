import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/AppHeader';
import { LinkButton } from '@/components/Button';
import { CheckIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import {
  fetchMyObservations,
  fetchObservation,
  observationErrorMessage,
  type ObservationPage,
  type ObservationRecord,
} from '@/features/observation/api';
import {
  recordCodes,
  recordDate,
  recordLabels,
  SUPPORT_BADGE,
  supportBadge,
} from '@/features/observation/format';
import { formatLeft, useEditCountdown } from '@/features/observation/useEditCountdown';
import { openRecord } from '@/features/record/openRecord';
import { isApiConfigured } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';
import { useTabBarSpace } from '@/lib/useTabBarSpace';

/** 7. 저장 완료 · 내 기록 (saved 파라미터가 있으면 위에 저장 완료를 보여준다) */
export default function MyRecordsScreen() {
  const tabBarSpace = useTabBarSpace();
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  const list = useAsync('my-observations', () => fetchMyObservations(), (e) =>
    observationErrorMessage(e, '기록을 불러오지 못했어요.'),
  );
  const savedRecord = useAsync(saved ? `observation:${saved}` : null, () => fetchObservation(saved!), (e) =>
    observationErrorMessage(e, '저장한 기록을 불러오지 못했어요.'),
  );
  const more = useMorePages();

  const { reload: reloadList } = list;
  const { reload: reloadSaved } = savedRecord;
  const { reset: resetMore } = more;
  const [pulled, setPulled] = useState(false);
  const refresh = useCallback(() => {
    resetMore();
    reloadList();
    reloadSaved();
  }, [resetMore, reloadList, reloadSaved]);

  // 탭에 돌아올 때마다(저장·수정 후 포함) 새로 불러온다
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      setPulled(false);
      refresh();
    }, [refresh]),
  );

  const firstPage = list.state === 'ready' ? list.data : null;
  const records = firstPage ? dedupe([firstPage, ...more.pages]) : [];
  const lastPage = more.pages.at(-1) ?? firstPage;

  // 상세를 못 받으면(열람 권한 밖 등) 이미 받은 목록에서 찾는다
  const savedData =
    savedRecord.state === 'ready'
      ? savedRecord.data
      : savedRecord.state === 'error'
        ? records.find((r) => r.id === saved)
        : undefined;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        {!saved && <AppHeader />}
        <ScrollView
          // iOS 탭바가 화면 위에 떠 있어 마지막 내용이 가리지 않게 그만큼 띄운다
          contentContainerStyle={[styles.scroll, { paddingBottom: 24 + tabBarSpace }]}
          refreshControl={
            <RefreshControl
              refreshing={pulled && list.state === 'ready' && list.refreshing}
              onRefresh={() => {
                setPulled(true);
                refresh();
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {savedData && <SavedPanel record={savedData} />}

          <View style={styles.body}>
            <View style={styles.head}>
              <Text style={styles.headTitle} accessibilityRole="header">
                내가 남긴 기록
              </Text>
              <Text style={styles.headHint}>최근 30일</Text>
            </View>

            {firstPage ? (
              records.length === 0 ? (
                <Text style={styles.empty}>최근 30일 동안 남긴 기록이 없어요.</Text>
              ) : (
                records.map((r) => <RecordRow key={r.id} record={r} />)
              )
            ) : list.state === 'error' ? (
              <View style={styles.center}>
                <Text style={styles.error}>{list.message}</Text>
                <LinkButton label="다시 불러오기" onPress={list.reload} />
              </View>
            ) : (
              <ActivityIndicator style={styles.loading} color={colors.primary} />
            )}

            {lastPage?.has_more && lastPage.next_cursor && (
              <View style={styles.center}>
                {more.error && <Text style={styles.error}>{more.error}</Text>}
                {more.loading ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <LinkButton
                    label={more.error ? '다시 시도' : '이전 기록 더 보기'}
                    onPress={() => more.load(lastPage.next_cursor!)}
                  />
                )}
              </View>
            )}

            <StatusLegend />
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/** "더 보기"로 불러온 다음 페이지들. 새로고침하면 비운다. */
function useMorePages() {
  const [pages, setPages] = useState<ObservationPage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 새로고침 뒤에 늦게 도착한 이전 응답은 버린다
  const generation = useRef(0);

  const reset = useCallback(() => {
    generation.current += 1;
    setPages([]);
    setLoading(false);
    setError(null);
  }, []);

  const load = (cursor: string) => {
    if (loading) return;
    const gen = generation.current;
    setLoading(true);
    setError(null);
    fetchMyObservations(cursor).then(
      (page) => {
        if (gen !== generation.current) return;
        setPages((p) => [...p, page]);
        setLoading(false);
      },
      (e) => {
        if (gen !== generation.current) return;
        setError(observationErrorMessage(e, '이전 기록을 불러오지 못했어요.'));
        setLoading(false);
      },
    );
  };

  return { pages, loading, error, load, reset };
}

function dedupe(pages: ObservationPage[]): ObservationRecord[] {
  const seen = new Set<string>();
  return pages
    .flatMap((p) => p.observations)
    .filter((r) => !seen.has(r.id) && (seen.add(r.id), true));
}

function openEdit(record: ObservationRecord) {
  // 서버의 reference 는 학번(예: 20312)이라 학년·반을 알 수 없다. 시연 데이터의 "2-3" 형식일 때만 쓴다.
  const [, grade, classNo] = /^(\d+)-(\d+)$/.exec(record.student?.reference ?? '') ?? [];
  router.push({
    pathname: '/observation/[studentId]',
    params: {
      studentId: record.student_id,
      name: record.student?.display_name ?? '학생',
      ...(grade && { grade }),
      ...(classNo && { classNo }),
      edit: record.id,
    },
  });
}

function SavedPanel({ record }: { record: ObservationRecord }) {
  const name = record.student?.display_name ?? '학생';
  const strengths = record.format === 'coded' && record.observations.length > 0 ? record.strengths.length : 0;
  const left = useEditCountdown(record);
  const [, grade, classNo] = /^(\d+)-(\d+)$/.exec(record.student?.reference ?? '') ?? [];

  const next = () => {
    // 저장 완료는 한 번만 보여준다. 탭으로 돌아왔을 때는 목록만 보이게 한다.
    router.setParams({ saved: undefined });
    openRecord(grade && classNo ? { classroom: `${grade}학년 ${classNo}반` } : {});
  };

  return (
    <View style={styles.saved}>
      <View style={styles.savedIcon}>
        <CheckIcon size={30} color={colors.primaryInk} />
      </View>
      <Text style={styles.savedTitle} accessibilityRole="header">
        기록했어요
      </Text>
      <Text style={styles.savedBody}>
        {name} 학생 · {recordLabels(record)}
        {strengths > 0 && `\n강점 ${strengths}개 함께 기록`}
      </Text>
      {/* 서버에는 고치기 API 가 없어 시연 모드에서만 고칠 수 있는 시간을 보여준다 */}
      {!isApiConfigured && (
        <Text
          style={[styles.savedTimer, left === 0 && styles.savedTimerOff]}
          accessibilityLiveRegion="polite"
          accessibilityLabel={
            left > 0 ? `${Math.ceil(left / 60)}분 안에 고칠 수 있어요` : '고칠 수 있는 시간이 지났어요'
          }
        >
          {left > 0 ? `${formatLeft(left)} 안에 고칠 수 있어요` : '고칠 수 있는 시간이 지났어요'}
        </Text>
      )}
      <View style={styles.savedActions}>
        {left > 0 && (
          <Pressable
            accessibilityRole="button"
            onPress={() => openEdit(record)}
            style={({ pressed }) => [styles.outline, pressed && styles.outlinePressed]}
          >
            <Text style={styles.outlineLabel}>고치기</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={next}
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
        >
          <Text style={styles.primaryLabel}>같은 반 다른 학생</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RecordRow({ record }: { record: ObservationRecord }) {
  if (record.unavailable) return <UnavailableRow record={record} />;
  return <AvailableRow record={record} />;
}

/** 내가 저장했지만 지금 권한으로는 열 수 없는 기록. 서버가 내용을 주지 않아 저장 시각만 보인다. */
function UnavailableRow({ record }: { record: ObservationRecord }) {
  const line = `${recordDate(record.created_at)} 저장`;
  return (
    <View
      accessible
      accessibilityLabel={`저장된 기록, 내용은 볼 수 없어요. ${line}`}
      style={styles.row}
    >
      <View style={styles.flex}>
        <Text style={[styles.rowTitle, styles.rowMuted]}>저장된 기록</Text>
        <Text style={styles.rowSub}>
          {line}. 저장은 잘 됐어요. 내용은 담임이나 상담 선생님처럼 이 학생 기록을 볼 수 있는 선생님에게만 보여요.
        </Text>
      </View>
    </View>
  );
}

function AvailableRow({ record }: { record: ObservationRecord }) {
  const badge = supportBadge(record.support_status);
  const left = useEditCountdown(record);
  const title = [record.student?.display_name ?? '학생', record.student?.reference].filter(Boolean).join(' · ');
  const line = `${recordDate(record.created_at)} · ${recordCodes(record)}`;
  const editable = left > 0;

  return (
    <Pressable
      disabled={!editable}
      onPress={() => openEdit(record)}
      accessibilityRole={editable ? 'button' : undefined}
      accessibilityLabel={`${title}. ${line}. ${badge.label}${editable ? '. 눌러서 고치기' : ''}`}
      style={({ pressed }) => [styles.row, editable && styles.rowEditable, pressed && styles.rowPressed]}
    >
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {line}
        </Text>
        {editable && <Text style={styles.rowEdit}>고치기 · {formatLeft(left)} 남음 ›</Text>}
      </View>
      <StatusBadge tone={badge.tone} label={badge.label} />
    </Pressable>
  );
}

function StatusBadge({ tone, label }: { tone: 'gray' | 'blue' | 'green'; label: string }) {
  return (
    <View style={[styles.badge, styles[`badge_${tone}`]]}>
      <Text style={[styles.badgeText, styles[`badgeText_${tone}`]]}>{label}</Text>
    </View>
  );
}

/** 상태 3단계 안내 */
function StatusLegend() {
  return (
    <View style={styles.legend}>
      {Object.values(SUPPORT_BADGE).map((b) => (
        <View key={b.label} style={styles.legendRow}>
          <StatusBadge tone={b.tone} label={b.label} />
          <Text style={styles.legendText}>{b.description}</Text>
        </View>
      ))}
      <Text style={styles.foot}>구체적인 지원 내용은 학생 보호를 위해 보이지 않아요.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 24 },
  center: { alignItems: 'center', gap: 8, paddingVertical: 24 },
  loading: { marginVertical: 32 },

  saved: {
    backgroundColor: colors.surface,
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 24,
    paddingBottom: 26,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  savedIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
  },
  savedTitle: { fontSize: 21, fontWeight: '700', marginTop: 16 },
  savedBody: { fontSize: 13, lineHeight: 21, color: colors.ink2, textAlign: 'center', marginTop: 10 },
  savedTimer: { fontSize: 13, fontWeight: '700', color: colors.primaryInk, marginTop: 6, fontVariant: ['tabular-nums'] },
  savedTimerOff: { color: colors.ink3, fontWeight: '400' },
  savedActions: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 20 },
  outline: {
    flex: 1,
    height: 48,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outlinePressed: { backgroundColor: colors.bg },
  outlineLabel: { fontSize: 14.5, fontWeight: '600' },
  primary: {
    flex: 1.2,
    height: 48,
    borderRadius: radius.lg,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryPressed: { backgroundColor: colors.primaryPressed },
  primaryLabel: { color: '#fff', fontSize: 14.5, fontWeight: '700' },

  body: { paddingHorizontal: 20, paddingTop: 22 },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 12 },
  headTitle: { fontSize: 16, fontWeight: '700' },
  headHint: { fontSize: 12, color: colors.ink3 },
  empty: { fontSize: 13, color: colors.ink3, textAlign: 'center', paddingVertical: 32 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    paddingHorizontal: 15,
    paddingVertical: 14,
    marginBottom: 12,
  },
  rowTitle: { fontSize: 15, fontWeight: '700' },
  rowSub: { fontSize: 12, color: colors.ink2, marginTop: 4 },
  rowMuted: { color: colors.ink3 },
  rowEditable: { borderColor: colors.primary },
  rowPressed: { backgroundColor: colors.bg },
  rowEdit: { fontSize: 12, fontWeight: '700', color: colors.primaryInk, marginTop: 6, fontVariant: ['tabular-nums'] },
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6, minWidth: 58, alignItems: 'center' },
  badge_gray: { backgroundColor: '#EDF0EF' },
  badge_blue: { backgroundColor: colors.blueSoft },
  badge_green: { backgroundColor: colors.primarySoft },
  badgeText: { fontSize: 11.5, fontWeight: '700' },
  badgeText_gray: { color: colors.ink2 },
  badgeText_blue: { color: colors.blueInk },
  badgeText_green: { color: colors.primaryInk },

  legend: { gap: 8, marginTop: 10, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  legendText: { fontSize: 12, color: colors.ink2, flex: 1 },
  foot: { fontSize: 11.5, lineHeight: 18, color: colors.ink3, marginTop: 2 },
});
