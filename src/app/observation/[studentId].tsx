import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, LinkButton } from '@/components/Button';
import { AlertIcon, DocumentIcon, StarIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { ApiError } from '@/lib/api/client';
import {
  apiErrorCode,
  createObservation,
  editObservation,
  newRequestId,
  observationErrorMessage,
  type ObservationData,
  type ObservationRecord,
} from '@/features/observation/api';
import {
  AREAS,
  LIMITS,
  STRENGTH,
  type AreaCode,
  type Category,
  type Intensity,
  type ObservationCatalog,
  type ObservationCode,
  type Place,
} from '@/features/observation/catalog';
import { CodeButton, Pill, StrengthButton } from '@/features/observation/Choice';
import { PhotoField } from '@/features/observation/ObservationPhoto';
import type { PickedPhoto } from '@/features/observation/photo';
import { ObservedAtPicker } from '@/features/observation/ObservedAtPicker';
import { useObservationCatalog } from '@/features/observation/useObservationCatalog';
import { formatLeft, useEditCountdown } from '@/features/observation/useEditCountdown';
import { useObservationRecord } from '@/features/observation/useObservationRecord';
import { StudentHeader } from '@/features/students/StudentHeader';
import { useStudentParams, type StudentRef } from '@/features/students/student';

const GUTTER = 16;

/**
 * 4. 10초 관찰 기록 (영역 코드 · 항목 · 강점)
 * `edit` 파라미터가 있으면 저장 후 5분 안의 기록을 고친다.
 */
export default function ObservationScreen() {
  const student = useStudentParams();
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const catalog = useObservationCatalog();
  const existing = useObservationRecord(edit);

  const loading = catalog.state === 'loading' || existing.state === 'loading';
  const failed = catalog.state === 'error' ? catalog : existing.state === 'error' ? existing : null;

  let body: ReactNode;
  if (loading) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  } else if (failed) {
    body = (
      <View style={styles.center}>
        <Text style={styles.errorText}>{failed.message}</Text>
        <LinkButton
          label="다시 불러오기"
          onPress={() => {
            catalog.reload();
            existing.reload();
          }}
        />
      </View>
    );
  } else if (catalog.state === 'ready') {
    const initial = existing.state === 'ready' ? existing.data : null;
    body = <CodedForm student={student} catalog={catalog.data} initial={initial} />;
  }

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <StudentHeader
            student={student}
            right={
              <View style={styles.headerActions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="지원 기록 보기"
                  onPress={() => router.push({ pathname: '/support/[studentId]', params: student.params })}
                  style={({ pressed }) => [styles.support, pressed && styles.supportPressed]}
                >
                  <DocumentIcon size={20} color={colors.ink2} />
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="위기 신호 알리기"
                  onPress={() => router.push({ pathname: '/crisis/[studentId]', params: student.params })}
                  style={({ pressed }) => [styles.crisis, pressed && styles.crisisPressed]}
                >
                  <AlertIcon size={16} color={colors.crisis} />
                  <Text style={styles.crisisLabel}>위기 신호</Text>
                </Pressable>
              </View>
            }
          />
          {body}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

type FormProps = { student: StudentRef; initial: ObservationRecord | null };

/**
 * 새 기록: 같은 내용으로 다시 저장하면 같은 Idempotency-Key 를 보내 중복 저장을 막고,
 * 내용이 바뀌면 새 키를 쓴다 (서버 IDEMPOTENCY_CONFLICT 방지).
 * 서버는 학생을 학년·반·번호·이름으로 찾으므로 셋 중 하나라도 모르면 저장하지 않는다.
 * 고치기: 불러온 version 을 함께 보낸다(서버에 고치기 API 가 없어 지금은 쓰이지 않는다).
 */
function useSave(student: StudentRef, initial: ObservationRecord | null) {
  const idRef = useRef<{ key: string; id: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /** photo: undefined = 그대로(새 기록은 사진 없음), null = 붙어 있던 사진 지우기, 값 = 새 사진 */
  const save = async (data: ObservationData, photo: PickedPhoto | null | undefined) => {
    if (saving) return;
    setError(null);
    setSaving(true);
    const upload = photo && { mime: photo.mime, content_base64: photo.content_base64 };
    try {
      let record: ObservationRecord;
      if (initial) {
        // 사진을 건드리지 않았으면 photo 키를 빼서 서버가 기존 사진을 유지하게 한다
        record = await editObservation(
          initial.id,
          { ...data, version: initial.version, ...(photo !== undefined && { photo: upload || null }) },
          initial,
        );
      } else {
        if (student.grade == null || student.classNo == null || student.number == null) {
          setError(observationErrorMessage(new ApiError('STUDENT_INFO_MISSING', 0)));
          return;
        }
        const target = { grade: student.grade, class_no: student.classNo, student_no: student.number, name: student.name };
        const input = { ...data, student: target, ...(upload && { photo: upload }) };
        // 사진 내용(수 MB)은 키 비교에 넣지 않고 찍은 파일 주소로 같은 사진인지 본다
        const key = JSON.stringify({ ...data, student: target, photo: photo?.uri ?? null });
        if (idRef.current?.key !== key) idRef.current = { key, id: newRequestId() };
        record = await createObservation(input, idRef.current.id, {
          id: student.id,
          // 목록 표시용 "2-3"
          reference: [student.grade, student.classNo].join('-'),
        });
        idRef.current = null;
      }
      // 새 기록은 홈으로 돌아가 "저장했어요"를 띄우고, 내 기록에서 고친 기록은 내 기록으로 돌아간다
      if (initial) router.dismissTo({ pathname: '/my-records', params: { saved: record.id } });
      else router.dismissTo({ pathname: '/home', params: { saved: record.id } });
    } catch (e) {
      if (apiErrorCode(e) === 'IDEMPOTENCY_CONFLICT') idRef.current = null;
      setError(observationErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return { save, saving, error };
}

/** 고등학교: 영역 탭 + 항목 코드 + 강점 + 강도·장소·메모 */
function CodedForm({ student, catalog, initial }: FormProps & { catalog: ObservationCatalog }) {
  const [codes, setCodes] = useState<string[]>(() => initial?.observations.map((c) => c.code) ?? []);
  const [strengths, setStrengths] = useState<string[]>(() => initial?.strengths.map((c) => c.code) ?? []);
  const [intensity, setIntensity] = useState<Intensity | null>(initial?.intensity ?? null);
  const [place, setPlace] = useState<Place | null>(initial?.place ?? null);
  const [memo, setMemo] = useState(initial?.memo ?? '');
  const [photo, setPhoto] = useState<PickedPhoto | null | undefined>(undefined);
  // 직접 고른 관찰 시각. null 이면 새 기록은 지금(서버 저장 시각), 고치기는 기존 시각 그대로다.
  const [observedAt, setObservedAt] = useState<string | null>(null);
  const [area, setArea] = useState<AreaCode>(() => {
    // 고치기: 선택한 항목이 있는 첫 영역(L·E·B·H·F 순)에서 시작
    const picked = new Set(initial?.observations.map((c) => c.category));
    return AREAS.find((a) => picked.has(a.code))?.code ?? 'L';
  });
  const [peek, setPeek] = useState<ObservationCode | null>(null);
  const { save, saving, error } = useSave(student, initial);
  const left = useEditCountdown(initial);
  const expired = !!initial && left === 0;

  // 서버 코드표에 있는 영역만 탭으로 보여준다 (학교급별 노출 항목)
  const byCategory = useMemo(() => {
    const map = new Map<Category, ObservationCode[]>();
    for (const c of catalog.codes) map.set(c.category, [...(map.get(c.category) ?? []), c]);
    return map;
  }, [catalog]);
  const areas = AREAS.filter((a) => byCategory.has(a.code));
  const strengthCodes = byCategory.get('S') ?? [];
  const current = areas.find((a) => a.code === area) ?? areas[0];
  const categoryOf = useMemo(() => new Map(catalog.codes.map((c) => [c.code, c.category] as const)), [catalog]);
  const hasIn = (a: AreaCode) => codes.some((c) => categoryOf.get(c) === a);

  const toggle = (list: string[], set: (v: string[]) => void, code: string) => {
    setPeek(null);
    set(list.includes(code) ? list.filter((c) => c !== code) : [...list, code]);
  };

  const submit = () =>
    save({
      item_codes: [...codes].sort(),
      strength_codes: [...strengths].sort(),
      intensity,
      place,
      memo: memo.trim(),
      ...(observedAt && { observed_at: observedAt }),
    }, photo);

  const summary =
    codes.length === 0
      ? '어려움을 1개 이상 골라주세요'
      : `어려움 ${codes.length}개${strengths.length ? ` · 강점 ${strengths.length}개` : ''} 선택됨`;

  return (
    <>
      <ScrollView style={styles.flex} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.tabs} accessibilityRole="tablist">
          {areas.map((a) => {
            const on = a.code === current?.code;
            const marked = hasIn(a.code);
            return (
              <Pressable
                key={a.code}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${a.code} ${a.name}${marked ? ', 선택한 항목 있음' : ''}`}
                onPress={() => {
                  setPeek(null);
                  setArea(a.code);
                }}
                style={[styles.tab, on && styles.tabOn]}
              >
                <Text style={[styles.tabCode, on && styles.tabTextOn]}>{a.code}</Text>
                <Text style={[styles.tabName, on && styles.tabTextOn]}>{a.name}</Text>
                {marked && <View style={[styles.tabDot, on && styles.tabDotOn]} />}
              </Pressable>
            );
          })}
        </View>

        {current && (
          <>
            <View style={styles.listHead}>
              <Text style={styles.listTitle}>{catalog.areaTitles[current.code] ?? current.title}</Text>
              <Text style={styles.listHint}>길게 누르면 관찰 예시</Text>
            </View>
            {peek && peek.category === current.code && <Peek code={peek} onClose={() => setPeek(null)} />}
            <View style={styles.grid}>
              {(byCategory.get(current.code) ?? []).map((c) => (
                <CodeButton
                  key={c.code}
                  code={c.code}
                  label={c.label}
                  example={c.example}
                  selected={codes.includes(c.code)}
                  disabled={!codes.includes(c.code) && codes.length >= LIMITS.observationCodes}
                  onPress={() => toggle(codes, setCodes, c.code)}
                  onLongPress={() => setPeek(c)}
                />
              ))}
            </View>
          </>
        )}

        {strengthCodes.length > 0 && (
          <View style={styles.strengthBox}>
            <View style={styles.strengthHead}>
              <StarIcon />
              <Text style={styles.strengthTitle}>강점도 함께</Text>
              <Text style={styles.strengthCode}>{STRENGTH.code}</Text>
            </View>
            {peek?.category === 'S' && <Peek code={peek} onClose={() => setPeek(null)} />}
            <View style={styles.grid}>
              {strengthCodes.map((c) => (
                <StrengthButton
                  key={c.code}
                  code={c.code}
                  label={c.label}
                  example={c.example}
                  selected={strengths.includes(c.code)}
                  disabled={!strengths.includes(c.code) && strengths.length >= LIMITS.strengthCodes}
                  onPress={() => toggle(strengths, setStrengths, c.code)}
                  onLongPress={() => setPeek(c)}
                />
              ))}
            </View>
          </View>
        )}

        <Row label="강도">
          <View style={styles.pills} accessibilityRole="radiogroup">
            {catalog.intensities.map((v) => (
              <Pill
                key={v.code}
                fill
                label={v.label}
                accessibilityLabel={`강도 ${v.label}`}
                selected={intensity === v.code}
                onPress={() => setIntensity(intensity === v.code ? null : v.code)}
              />
            ))}
          </View>
        </Row>

        <Row label="장소">
          <View style={[styles.pills, styles.wrap]} accessibilityRole="radiogroup">
            {catalog.places.map((v) => (
              <Pill
                key={v.code}
                label={v.label}
                accessibilityLabel={`장소 ${v.label}`}
                selected={place === v.code}
                onPress={() => setPlace(place === v.code ? null : v.code)}
              />
            ))}
          </View>
        </Row>

        <Row label="시각">
          <ObservedAtPicker value={observedAt} onChange={setObservedAt} current={initial?.observed_at} />
        </Row>

        <Row label="메모">
          <TextInput
            value={memo}
            onChangeText={setMemo}
            maxLength={LIMITS.memo}
            multiline
            placeholder="본 그대로 짧게 (선택)"
            placeholderTextColor={colors.ink4}
            accessibilityLabel="메모, 선택"
            style={styles.memo}
            textAlignVertical="center"
          />
        </Row>

        <Row label="사진">
          <PhotoField initial={initial} value={photo} onChange={setPhoto} />
        </Row>
      </ScrollView>

      <Footer error={error} summary={summary} editLeft={initial ? left : null}>
        <Button
          label={saving ? '저장 중…' : initial ? '고친 내용 저장' : '기록 저장'}
          onPress={submit}
          disabled={codes.length === 0 || saving || expired}
        />
      </Footer>
    </>
  );
}

function Peek({ code, onClose }: { code: ObservationCode; onClose: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="예시 닫기" onPress={onClose} style={styles.peek}>
      <Text style={styles.peekTitle}>
        {code.label} <Text style={styles.peekCode}>{code.code}</Text>
      </Text>
      <Text style={styles.peekBody}>{code.example ?? '예시가 없어요.'}</Text>
    </Pressable>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.flex}>{children}</View>
    </View>
  );
}

function Footer({
  error,
  summary,
  editLeft,
  children,
}: {
  error: string | null;
  summary: string | null;
  /** 고치기일 때 남은 초. 새 기록이면 null */
  editLeft: number | null;
  children: ReactNode;
}) {
  return (
    <View style={styles.footer}>
      {editLeft != null && !error && (
        <Text
          style={[styles.editLeft, editLeft === 0 && styles.errorText]}
          accessibilityLiveRegion="polite"
        >
          {editLeft > 0
            ? `${formatLeft(editLeft)} 안에 저장해야 고칠 수 있어요`
            : '저장하고 5분이 지나 더 고칠 수 없어요.'}
        </Text>
      )}
      {error ? (
        <Text style={styles.errorText} accessibilityRole="alert">
          {error}
        </Text>
      ) : (
        <Text style={styles.summary}>
          {summary ? `${summary} · ` : ''}기록은 지원팀만 봐요
        </Text>
      )}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },

  crisis: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 40,
    paddingHorizontal: 12,
    borderRadius: radius.lg,
    borderWidth: 2,
    borderColor: colors.crisisLine,
    backgroundColor: colors.surface,
  },
  crisisPressed: { backgroundColor: colors.crisisSoft },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  support: {
    width: 40,
    height: 40,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  supportPressed: { backgroundColor: colors.bg },
  crisisLabel: { fontSize: 13.5, fontWeight: '700', color: colors.crisis },

  body: { paddingHorizontal: GUTTER, paddingTop: 14, paddingBottom: 28 },

  tabs: { flexDirection: 'row', gap: 6 },
  tab: {
    flex: 1,
    height: 52,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  tabCode: { fontSize: 10.5, fontWeight: '700', color: colors.ink2 },
  tabName: { fontSize: 13.5, fontWeight: '700', marginTop: 1 },
  tabTextOn: { color: '#fff' },
  tabDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: colors.blue,
  },
  tabDotOn: { borderWidth: 1, borderColor: '#fff', width: 8, height: 8 },

  listHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginTop: 18,
    marginBottom: 8,
  },
  listTitle: { fontSize: 14, fontWeight: '700' },
  listHint: { fontSize: 11, color: colors.ink3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },

  peek: {
    backgroundColor: colors.ink,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  peekTitle: { color: '#fff', fontSize: 13, fontWeight: '700' },
  peekCode: { color: colors.ink4, fontSize: 11, fontWeight: '400' },
  peekBody: { color: '#E8EDEB', fontSize: 12.5, lineHeight: 18, marginTop: 3 },

  strengthBox: {
    marginTop: 18,
    padding: 10,
    paddingTop: 12,
    borderRadius: 14,
    backgroundColor: colors.limeSoft,
  },
  strengthHead: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8, paddingLeft: 2 },
  strengthTitle: { fontSize: 14, fontWeight: '700' },
  strengthCode: { fontSize: 11.5, color: colors.ink3, marginLeft: 8 },

  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 14 },
  rowLabel: { width: 32, fontSize: 13.5, fontWeight: '700', lineHeight: 36 },
  pills: { flexDirection: 'row', gap: 6 },
  wrap: { flexWrap: 'wrap' },

  memo: {
    minHeight: 40,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 10,
    fontSize: 14,
    color: colors.ink,
  },

  footer: {
    paddingHorizontal: GUTTER,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  summary: { fontSize: 12, color: colors.ink2, textAlign: 'center' },
  editLeft: { fontSize: 12.5, fontWeight: '700', color: colors.primaryInk, textAlign: 'center', fontVariant: ['tabular-nums'] },
  errorText: { fontSize: 12.5, color: colors.danger, textAlign: 'center' },
});
