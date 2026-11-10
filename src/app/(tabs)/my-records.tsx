import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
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
  type ObservationRecord,
} from '@/features/observation/api';
import { recordCodes, recordDate, recordLabels, SUPPORT_BADGE } from '@/features/observation/format';
import { useAsync } from '@/lib/useAsync';

/** 7. 저장 완료 · 내 기록 (saved 파라미터가 있으면 위에 저장 완료를 보여준다) */
export default function MyRecordsScreen() {
  const { saved } = useLocalSearchParams<{ saved?: string }>();
  const list = useAsync('my-observations', () => fetchMyObservations(), (e) =>
    observationErrorMessage(e, '기록을 불러오지 못했어요.'),
  );
  const savedRecord = useAsync(saved ? `observation:${saved}` : null, () => fetchObservation(saved!), (e) =>
    observationErrorMessage(e, '저장한 기록을 불러오지 못했어요.'),
  );

  // 탭에 돌아올 때마다(저장·수정 후 포함) 새로 불러온다
  const { reload: reloadList } = list;
  const { reload: reloadSaved } = savedRecord;
  const firstFocus = useRef(true);
  useFocusEffect(
    useCallback(() => {
      if (firstFocus.current) {
        firstFocus.current = false;
        return;
      }
      reloadList();
      reloadSaved();
    }, [reloadList, reloadSaved]),
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        {!saved && <AppHeader />}
        <ScrollView contentContainerStyle={styles.scroll}>
          {savedRecord.state === 'ready' && <SavedPanel record={savedRecord.data} />}

          <View style={styles.body}>
            <View style={styles.head}>
              <Text style={styles.headTitle} accessibilityRole="header">
                내가 남긴 기록
              </Text>
              <Text style={styles.headHint}>최근 30일</Text>
            </View>

            {list.state === 'ready' ? (
              list.data.observations.length === 0 ? (
                <Text style={styles.empty}>최근 30일 동안 남긴 기록이 없어요.</Text>
              ) : (
                list.data.observations.map((r) => <RecordRow key={r.id} record={r} />)
              )
            ) : list.state === 'error' ? (
              <View style={styles.center}>
                <Text style={styles.error}>{list.message}</Text>
                <LinkButton label="다시 불러오기" onPress={list.reload} />
              </View>
            ) : (
              <ActivityIndicator style={styles.loading} color={colors.primary} />
            )}

            <Text style={styles.foot}>
              ‘지원 중’은 지원팀이 살펴보고 있다는 뜻이에요. 구체적인 지원 내용은 학생 보호를 위해 보이지 않아요.
            </Text>
          </View>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function SavedPanel({ record }: { record: ObservationRecord }) {
  const name = record.student?.display_name ?? '학생';
  const strengths = record.format === 'coded' && record.observations.length > 0 ? record.strengths.length : 0;
  // 서버의 reference 는 학번(예: 20312)이라 학년·반을 알 수 없다. 시연 데이터의 "2-3" 형식일 때만 쓴다.
  const [, grade, classNo] = /^(\d+)-(\d+)$/.exec(record.student?.reference ?? '') ?? [];

  const edit = () =>
    router.push({
      pathname: '/observation/[studentId]',
      params: {
        studentId: record.student_id,
        name,
        ...(grade && { grade }),
        ...(classNo && { classNo }),
        edit: record.id,
      },
    });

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
        {'\n'}
        {strengths > 0 && `강점 ${strengths}개 함께 기록 · `}
        {record.can_edit ? '5분 안에 고칠 수 있어요.' : '고칠 수 있는 시간이 지났어요.'}
      </Text>
      <View style={styles.savedActions}>
        {record.can_edit && (
          <Pressable
            accessibilityRole="button"
            onPress={edit}
            style={({ pressed }) => [styles.outline, pressed && styles.outlinePressed]}
          >
            <Text style={styles.outlineLabel}>고치기</Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.navigate({
              pathname: '/record',
              params: grade && classNo ? { classroom: `${grade}학년 ${classNo}반` } : {},
            })
          }
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
        >
          <Text style={styles.primaryLabel}>같은 반 다른 학생</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RecordRow({ record }: { record: ObservationRecord }) {
  const badge = SUPPORT_BADGE[record.support_status ?? 'NONE'];
  const title = [record.student?.display_name ?? '학생', record.student?.reference].filter(Boolean).join(' · ');
  const line = `${recordDate(record.created_at)} · ${recordCodes(record)}`;
  return (
    <View style={styles.row} accessible accessibilityLabel={`${title}. ${line}. ${badge.label}`}>
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {line}
        </Text>
      </View>
      <View style={[styles.badge, styles[`badge_${badge.tone}`]]}>
        <Text style={[styles.badgeText, styles[`badgeText_${badge.tone}`]]}>{badge.label}</Text>
      </View>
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
  badge: { borderRadius: radius.pill, paddingHorizontal: 10, paddingVertical: 6 },
  badge_gray: { backgroundColor: '#EDF0EF' },
  badge_blue: { backgroundColor: colors.blueSoft },
  badge_green: { backgroundColor: colors.primarySoft },
  badgeText: { fontSize: 11.5, fontWeight: '700' },
  badgeText_gray: { color: colors.ink2 },
  badgeText_blue: { color: colors.blueInk },
  badgeText_green: { color: colors.primaryInk },

  foot: { fontSize: 11.5, lineHeight: 18, color: colors.ink2, marginTop: 6 },
});
