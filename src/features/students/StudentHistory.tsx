import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { LinkButton } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';
import { fetchMyStaffAccess } from '@/features/auth/staffAccess';
import {
  fetchStudentObservations,
  setObservationCritical,
  type ObservationRecord,
} from '@/features/observation/api';
import { recordLabels } from '@/features/observation/format';
import { recordTimes } from '@/features/observation/time';
import { DEFAULT_INTENSITIES, DEFAULT_PLACES } from '@/features/observation/catalog';
import { ObservationPhotoView } from '@/features/observation/ObservationPhoto';
import { ApiError } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';
import {
  currentSupport,
  fetchStudentProgress,
  supportLevelLabel,
  supportLevelTone,
  type StudentProgress,
} from './progress';

/** 권한 밖(403, 404)은 오류가 아니라 '볼 수 없음'으로 안내한다 */
const noAccess = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404);

const errorText = (e: unknown, fallback: string) =>
  noAccess(e) ? '이 학생의 기록을 볼 권한이 없어요.' : fallback;

const dateText = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
};

/** 지원 단계: 가장 최근에 확정된 회의의 지원 수준과 회의 진행 목록 */
export function StudentProgressSection({ studentId }: { studentId: string }) {
  const progress = useAsync(`progress:${studentId}`, () => fetchStudentProgress(studentId), (e) =>
    errorText(e, '지원 단계를 불러오지 못했어요.'),
  );

  let body;
  if (progress.state === 'ready') {
    const list = progress.data;
    const current = currentSupport(list);
    const drafts = list.filter((p) => p.state !== 'FINALIZED').length;
    body =
      list.length === 0 ? (
        <Text style={styles.empty}>아직 열린 사례회의가 없어요.</Text>
      ) : (
        <View style={styles.card}>
          <View style={styles.levelRow}>
            <Text style={styles.levelCaption}>지금 지원 수준</Text>
            <LevelTag level={current?.support_level ?? null} />
          </View>
          {current?.finalized_at && (
            <Text style={styles.meta}>{dateText(current.finalized_at)} 회의에서 정했어요</Text>
          )}
          {drafts > 0 && <Text style={styles.meta}>준비 중인 회의 {drafts}건</Text>}
          {list.length > 1 && <History list={list} />}
        </View>
      );
  } else if (progress.state === 'error') {
    body = <Text style={styles.empty}>{progress.message}</Text>;
  } else {
    body = <ActivityIndicator style={styles.loading} color={colors.primary} />;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        지원 단계
      </Text>
      {body}
    </View>
  );
}

function History({ list }: { list: StudentProgress[] }) {
  return (
    <View style={styles.history}>
      {list.map((p) => (
        <View key={p.meeting_id} style={styles.historyRow}>
          <Text style={styles.historyDate}>
            {p.state === 'FINALIZED' && p.finalized_at ? dateText(p.finalized_at) : '회의 준비 중'}
          </Text>
          {p.state === 'FINALIZED' && <LevelTag level={p.support_level} small />}
        </View>
      ))}
    </View>
  );
}

function LevelTag({ level, small }: { level: string | null; small?: boolean }) {
  const tone = supportLevelTone(level);
  return (
    <View style={[styles.tag, tone === 'strong' ? styles.tagStrong : styles.tagMuted, small && styles.tagSmall]}>
      <Text style={[styles.tagText, tone === 'muted' ? styles.tagTextMuted : styles.tagTextBlue, small && styles.tagTextSmall]}>
        {supportLevelLabel(level)}
      </Text>
    </View>
  );
}

const optionLabel = (list: { code: string; label: string }[], code: string | null) =>
  list.find((o) => o.code === code)?.label;

/** 이번 학년도 관찰기록. 누가 썼는지는 서버가 알려주지 않는다. */
export function StudentObservationsSection({ studentId }: { studentId: string }) {
  const first = useAsync(`student-observations:${studentId}`, () => fetchStudentObservations(studentId), (e) =>
    errorText(e, '관찰기록을 불러오지 못했어요.'),
  );
  // 중대 기록 표시는 학교 관리자만 할 수 있다
  const access = useAsync('staff-access', fetchMyStaffAccess, () => '');
  const canMarkCritical = access.state === 'ready' && access.data?.school_role === 'SCHOOL_ADMIN';
  const [more, setMore] = useState<{ records: ObservationRecord[]; next: number | null } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState(false);

  let body;
  if (first.state === 'ready') {
    const records = [...first.data.observations, ...(more?.records ?? [])];
    const next = more ? more.next : first.data.next_offset;
    const loadMore = async () => {
      if (next == null || loadingMore) return;
      setLoadingMore(true);
      setMoreError(false);
      try {
        const page = await fetchStudentObservations(studentId, next);
        setMore((m) => ({ records: [...(m?.records ?? []), ...page.observations], next: page.next_offset }));
      } catch {
        setMoreError(true);
      } finally {
        setLoadingMore(false);
      }
    };
    body =
      records.length === 0 ? (
        <Text style={styles.empty}>이번 학년도 관찰기록이 없어요.</Text>
      ) : (
        <>
          {records.map((r) => (
            <ObservationRow key={r.id} record={r} canMarkCritical={canMarkCritical} />
          ))}
          {moreError && <Text style={styles.empty}>더 불러오지 못했어요.</Text>}
          {next != null && (
            <View style={styles.more}>
              {loadingMore ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <LinkButton label="더 보기" onPress={loadMore} />
              )}
            </View>
          )}
        </>
      );
  } else if (first.state === 'error') {
    body = (
      <View style={styles.errorRow}>
        <Text style={styles.empty}>{first.message}</Text>
        {!noAccess(first.error) && <LinkButton label="다시 불러오기" onPress={first.reload} />}
      </View>
    );
  } else {
    body = <ActivityIndicator style={styles.loading} color={colors.primary} />;
  }

  return (
    <View style={styles.section}>
      <Text style={styles.title} accessibilityRole="header">
        관찰기록
      </Text>
      <Text style={styles.desc}>이번 학년도 기록이에요. 누가 썼는지는 보이지 않아요.</Text>
      {body}
    </View>
  );
}

function ObservationRow({ record: r, canMarkCritical }: { record: ObservationRecord; canMarkCritical: boolean }) {
  const details = [
    r.strengths.length > 0 && r.observations.length > 0 && `강점 ${r.strengths.map((s) => s.label).join(', ')}`,
    optionLabel(DEFAULT_INTENSITIES, r.intensity) && `강도 ${optionLabel(DEFAULT_INTENSITIES, r.intensity)}`,
    optionLabel(DEFAULT_PLACES, r.place),
  ].filter(Boolean);
  const at = recordTimes(r);
  return (
    <View style={styles.row}>
      <Text style={styles.rowDate}>
        {at.saved ? `${at.observed} 관찰 · ${at.saved} 저장` : at.observed}
      </Text>
      <Text style={styles.rowTitle}>{recordLabels(r)}</Text>
      {details.length > 0 && <Text style={styles.meta}>{details.join(', ')}</Text>}
      {!!r.memo && (
        <Text style={styles.memo} selectable>
          {r.memo}
        </Text>
      )}
      {r.has_photo && <ObservationPhotoView record={r} />}
      {canMarkCritical && <CriticalToggle id={r.id} />}
    </View>
  );
}

/**
 * 중대 기록 표시. 서버가 지금 표시 여부를 알려주지 않아 처음에는 '표시하기'만 보여주고,
 * 이번에 표시한 기록에만 '중대 기록'과 해제를 보여준다. 같은 값을 다시 보내도 결과는 같다.
 */
function CriticalToggle({ id }: { id: string }) {
  const [critical, setCritical] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const change = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      await setObservationCritical(id, next);
      setCritical(next);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={styles.criticalRow}>
      {critical && (
        <View style={[styles.tag, styles.tagStrong, styles.tagSmall]}>
          <Text style={[styles.tagText, styles.tagTextBlue, styles.tagTextSmall]}>중대 기록</Text>
        </View>
      )}
      {busy ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : (
        <LinkButton
          label={critical ? '중대 기록 표시 해제' : '중대 기록으로 표시'}
          onPress={() => change(!critical)}
        />
      )}
      {failed && <Text style={styles.criticalError}>바꾸지 못했어요</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: 28 },
  title: { fontSize: 16, fontWeight: '700' },
  desc: { fontSize: 12.5, lineHeight: 18, color: colors.ink2, marginTop: 4 },
  loading: { marginTop: 16 },
  empty: { fontSize: 13, lineHeight: 19, color: colors.ink3, marginTop: 12 },
  errorRow: { gap: 8, alignItems: 'flex-start' },
  card: {
    marginTop: 12,
    padding: 16,
    gap: 6,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  levelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  levelCaption: { fontSize: 14, fontWeight: '600', color: colors.ink },
  meta: { fontSize: 12.5, lineHeight: 18, color: colors.ink2 },
  history: { marginTop: 8, paddingTop: 10, gap: 10, borderTopWidth: 1, borderTopColor: colors.line },
  historyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  historyDate: { fontSize: 13, color: colors.ink2 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radius.pill },
  tagSmall: { paddingHorizontal: 8, paddingVertical: 3 },
  tagStrong: { backgroundColor: colors.blueSoft },
  tagMuted: { backgroundColor: colors.bg },
  tagText: { fontSize: 13, fontWeight: '700' },
  tagTextSmall: { fontSize: 11.5 },
  tagTextBlue: { color: colors.blue },
  tagTextMuted: { color: colors.ink2 },
  row: {
    marginTop: 10,
    padding: 14,
    gap: 4,
    borderRadius: 12,
    backgroundColor: colors.surface,
  },
  rowDate: { fontSize: 12, color: colors.ink3 },
  rowTitle: { fontSize: 14.5, fontWeight: '600', color: colors.ink },
  memo: { fontSize: 13.5, lineHeight: 20, color: colors.ink2, marginTop: 2 },
  more: { marginTop: 12, alignItems: 'center' },
  criticalRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  criticalError: { fontSize: 12, color: colors.ink3 },
});
