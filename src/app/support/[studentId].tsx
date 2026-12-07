import { useState } from 'react';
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
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius, space } from '@/constants/theme';
import { StudentHeader } from '@/features/students/StudentHeader';
import { StudentObservationsSection, StudentProgressSection } from '@/features/students/StudentHistory';
import { useStudentParams } from '@/features/students/student';
import {
  fetchSupportRecord,
  saveSupportRecord,
  SUPPORT_NOTE_MAX,
  supportRecordErrorMessage,
  type SupportRecord,
} from '@/features/students/supportRecord';
import { usePreventCapture } from '@/features/students/usePreventCapture';
import { ApiError } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';

/**
 * 학생 지원 기록 보기·고치기 (GET/POST /api/students/{id}).
 * 아래에 지원 단계(GET /api/students/{id}/progress)와 이번 학년도 관찰기록(GET /api/students/{id}/observations)을 함께 보여준다.
 * 담당 교사들이 함께 쓰는 한 장짜리 메모다. 저장할 때 전체 내용과 마지막으로 받은 version 을 보내고,
 * 그 사이 다른 선생님이 고쳤으면(RECORD_CHANGED) 쓰던 내용은 그대로 두고 지금 저장된 내용을 함께 보여준다.
 */
export default function SupportRecordScreen() {
  usePreventCapture('support-record');
  const student = useStudentParams();
  const loaded = useAsync(
    `support:${student.id}`,
    () => fetchSupportRecord(student.id, student.name),
    (e) => supportRecordErrorMessage(e, '지원 기록을 불러오지 못했어요.'),
  );

  let body;
  if (loaded.state === 'ready') {
    body = <Editor key={`${loaded.data.id}:${loaded.data.version}`} studentId={student.id} initial={loaded.data} />;
  } else if (loaded.state === 'error') {
    body = (
      <View style={styles.center}>
        <Text style={styles.errorText}>{loaded.message}</Text>
        {!(loaded.error instanceof ApiError && loaded.error.code === 'NOT_FOUND') && (
          <LinkButton label="다시 불러오기" onPress={loaded.reload} />
        )}
      </View>
    );
  } else {
    body = (
      <View style={styles.center}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <StudentHeader student={student} />
          {body}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

function Editor({ studentId, initial }: { studentId: string; initial: SupportRecord }) {
  // base: 서버에 저장돼 있다고 알고 있는 내용과 version
  const [base, setBase] = useState(initial);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(initial.support_note);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // RECORD_CHANGED 뒤에 받아 온, 다른 선생님이 저장한 내용
  const [theirs, setTheirs] = useState<string | null>(null);

  const dirty = draft !== base.support_note;
  const tooLong = draft.length > SUPPORT_NOTE_MAX;

  const startEdit = () => {
    setDraft(base.support_note);
    setEditing(true);
    setNotice(null);
    setError(null);
  };

  const cancel = () => {
    setDraft(base.support_note);
    setEditing(false);
    setTheirs(null);
    setError(null);
  };

  const save = async () => {
    if (saving || tooLong) return;
    if (!dirty) {
      setEditing(false);
      setTheirs(null);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await saveSupportRecord(studentId, draft, base.version);
      setBase(saved);
      setDraft(saved.support_note);
      setEditing(false);
      setTheirs(null);
      setNotice('저장했어요.');
    } catch (e) {
      setError(supportRecordErrorMessage(e, '저장하지 못했어요. 다시 시도해주세요.'));
      if (e instanceof ApiError && e.code === 'RECORD_CHANGED') {
        // 쓰던 내용은 지키고, 최신 내용과 version 을 받아 와 비교할 수 있게 한다
        try {
          const latest = await fetchSupportRecord(studentId);
          setBase(latest);
          setTheirs(latest.support_note);
        } catch {
          // 최신 내용을 못 받으면 오류 문구만 남긴다
        }
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={styles.title}>지원 기록</Text>
          {!editing && (
            <Pressable
              accessibilityRole="button"
              onPress={startEdit}
              hitSlop={8}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Text style={styles.editLink}>{base.support_note ? '고치기' : '쓰기'}</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.desc}>담당 선생님들이 함께 보는 기록이에요. 관찰한 사실과 지원 내용을 적어주세요.</Text>

        {notice && !editing && (
          <View style={styles.ok} accessibilityLiveRegion="polite">
            <Text style={styles.okText}>{notice}</Text>
          </View>
        )}

        {theirs != null && (
          <View style={styles.conflict}>
            <Text style={styles.conflictTitle}>지금 저장된 내용</Text>
            <Text style={styles.conflictBody} selectable>
              {theirs || '(비어 있음)'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setDraft(theirs)}
              hitSlop={8}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Text style={styles.editLink}>이 내용으로 바꾸고 이어 쓰기</Text>
            </Pressable>
          </View>
        )}

        {editing ? (
          <>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={setDraft}
              multiline
              autoFocus
              textAlignVertical="top"
              placeholder="예) 11/20 상담 후 담임·상담교사 주 1회 면담하기로 함"
              placeholderTextColor={colors.ink4}
              accessibilityLabel="지원 기록"
            />
            <Text style={[styles.count, tooLong && styles.countOver]}>
              {draft.length.toLocaleString()} / {SUPPORT_NOTE_MAX.toLocaleString()}자
            </Text>
          </>
        ) : (
          <View style={styles.card}>
            {base.support_note ? (
              <Text style={styles.note} selectable>
                {base.support_note}
              </Text>
            ) : (
              <Text style={styles.empty}>아직 지원 기록이 없어요.</Text>
            )}
          </View>
        )}

        {/* 고치는 동안에는 쓰는 칸에 집중하도록 숨긴다 */}
        {!editing && (
          <>
            <StudentProgressSection studentId={studentId} />
            <StudentObservationsSection studentId={studentId} />
          </>
        )}
      </ScrollView>

      {editing && (
        <View style={styles.footer}>
          {error && (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          )}
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={cancel}
              disabled={saving}
              style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>취소</Text>
            </Pressable>
            <View style={styles.flex}>
              <Button label={saving ? '저장하는 중…' : '저장'} disabled={saving || tooLong} onPress={save} />
            </View>
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  errorText: { fontSize: 13, lineHeight: 19, color: colors.danger, textAlign: 'center' },
  body: { paddingHorizontal: space.gutter, paddingTop: 18, paddingBottom: 24 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 16, fontWeight: '700' },
  editLink: { fontSize: 13, fontWeight: '700', color: colors.primary },
  desc: { fontSize: 12.5, lineHeight: 18, color: colors.ink2, marginTop: 4 },
  ok: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, marginTop: 12 },
  okText: { fontSize: 12.5, color: colors.primaryInk },
  conflict: {
    marginTop: 12,
    padding: 12,
    gap: 8,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.orangeInk,
    backgroundColor: colors.orangeSoft,
  },
  conflictTitle: { fontSize: 12, fontWeight: '700', color: colors.orangeInk },
  conflictBody: { fontSize: 13.5, lineHeight: 20, color: colors.ink },
  card: {
    marginTop: 14,
    padding: 16,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  note: { fontSize: 14.5, lineHeight: 22, color: colors.ink },
  empty: { fontSize: 13, color: colors.ink3 },
  input: {
    marginTop: 14,
    minHeight: 220,
    padding: 14,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    fontSize: 14.5,
    lineHeight: 22,
    color: colors.ink,
  },
  count: { fontSize: 12, color: colors.ink3, textAlign: 'right', marginTop: 6 },
  countOver: { color: colors.danger, fontWeight: '700' },
  footer: { paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: 16, gap: 10 },
  error: { fontSize: 12, lineHeight: 18, color: colors.danger, textAlign: 'center' },
  actions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  cancel: {
    height: 50,
    paddingHorizontal: 20,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { fontSize: 15, fontWeight: '600', color: colors.ink2 },
  pressed: { opacity: 0.6 },
});
