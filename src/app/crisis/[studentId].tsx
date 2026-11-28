import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LinkButton } from '@/components/Button';
import { ChevronLeftIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import {
  createCrisisAlert,
  crisisErrorMessage,
  DEFAULT_RECIPIENTS,
  fetchCrisisCodes,
  type CrisisCode,
} from '@/features/crisis/api';
import { newRequestId } from '@/features/observation/api';
import { goBack } from '@/features/students/StudentHeader';
import { studentShortLabel, useStudentParams } from '@/features/students/student';
import { useAsync } from '@/lib/useAsync';

/** 5. 위기 신호(C) 선택 */
export default function CrisisScreen() {
  const student = useStudentParams();
  const codes = useAsync(
    `crisis-codes:${student.id}`,
    () => fetchCrisisCodes(student.id),
    (e) => crisisErrorMessage(e, '위기 항목을 불러오지 못했어요.'),
  );
  const [selected, setSelected] = useState<CrisisCode | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef<{ code: CrisisCode; id: string } | null>(null);

  const short = studentShortLabel(student);
  const item = codes.state === 'ready' ? codes.data.codes.find((c) => c.code === selected) : undefined;

  const send = async () => {
    if (!item || sending) return;
    // 같은 항목으로 다시 누르면 같은 request_id → 서버가 중복 알림을 만들지 않는다
    if (requestRef.current?.code !== item.code) requestRef.current = { code: item.code, id: newRequestId() };
    setError(null);
    setSending(true);
    try {
      const created = await createCrisisAlert(
        {
          request_id: requestRef.current.id,
          student_id: student.id,
          crisis_code: item.code,
          // 서버는 content 를 필수로 받지만 디자인에는 입력칸이 없어 항목 이름을 보낸다
          content: `${item.code} ${item.label}`,
        },
        { studentName: student.name },
      );
      router.replace({
        pathname: '/crisis/sent/[alertId]',
        params: { alertId: created.id, code: item.code, label: item.label, name: student.name },
      });
    } catch (e) {
      setError(crisisErrorMessage(e));
    } finally {
      setSending(false);
    }
  };

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['bottom']}>
        <SafeAreaView edges={['top']} style={styles.top}>
          <View style={styles.topBar}>
            <Pressable accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={10} onPress={goBack} style={styles.back}>
              <ChevronLeftIcon color="#fff" />
            </Pressable>
            <Text style={styles.title} accessibilityRole="header">
              위기 신호
            </Text>
            <View style={styles.studentPill}>
              <Text style={styles.studentPillText} numberOfLines={1}>
                {student.name}
                {short ? ` · ${short}` : ''}
              </Text>
            </View>
          </View>
          <Text style={styles.lead}>누적을 기다리지 않고 바로 담당자에게 알려요. 교외에서도 즉시 전달됩니다.</Text>
        </SafeAreaView>

        {codes.state === 'ready' ? (
          <ScrollView style={styles.flex} contentContainerStyle={styles.list} accessibilityRole="radiogroup">
            {codes.data.codes.map((c) => {
              const on = c.code === selected;
              return (
                <Pressable
                  key={c.code}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${c.label} ${c.code}. ${c.description}. 알림 대상 ${DEFAULT_RECIPIENTS[c.code].join(', ')}`}
                  onPress={() => setSelected(on ? null : c.code)}
                  style={[styles.card, on && styles.cardOn]}
                >
                  <View style={[styles.radio, on && styles.radioOn]}>{on && <View style={styles.radioDot} />}</View>
                  <View style={styles.flex}>
                    <Text style={styles.cardTitle}>
                      {c.label} {c.code}
                    </Text>
                    <Text style={styles.cardDesc}>{c.description}</Text>
                  </View>
                  <Text style={styles.to}>{DEFAULT_RECIPIENTS[c.code].join(' ·\n')}</Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : (
          <View style={[styles.flex, styles.center]}>
            {codes.state === 'error' ? (
              <>
                <Text style={styles.error}>{codes.message}</Text>
                <LinkButton label="다시 불러오기" onPress={codes.reload} />
              </>
            ) : (
              <ActivityIndicator color={colors.crisis} />
            )}
          </View>
        )}

        <View style={styles.footer}>
          {error ? (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          ) : (
            <Text style={styles.footNote}>
              {item ? `알림 대상: ${DEFAULT_RECIPIENTS[item.code].join(' · ')}` : '알릴 항목을 골라주세요'}
            </Text>
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: !item || sending }}
            disabled={!item || sending}
            onPress={send}
            style={({ pressed }) => [styles.send, pressed && styles.sendPressed, (!item || sending) && styles.sendOff]}
          >
            <Text style={styles.sendLabel}>{sending ? '알리는 중…' : '지금 알리기'}</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.surface },
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },

  top: { backgroundColor: colors.crisis, paddingBottom: 16 },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 8, paddingRight: 12, height: 56, gap: 6 },
  back: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, color: '#fff', fontSize: 17, fontWeight: '700' },
  studentPill: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: radius.pill,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: 160,
  },
  studentPillText: { color: '#fff', fontSize: 12 },
  lead: { color: '#FBE9E6', fontSize: 12.5, lineHeight: 19, paddingHorizontal: 20 },

  list: { padding: 16, gap: 10 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 64,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.crisisBorder,
    backgroundColor: colors.surface,
  },
  cardOn: { borderWidth: 2, padding: 11, borderColor: colors.crisisLine, backgroundColor: colors.crisisSoft },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.ink4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { borderColor: colors.crisis },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.crisis },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  cardDesc: { fontSize: 12, color: colors.ink2, marginTop: 3 },
  to: { maxWidth: 96, fontSize: 11, lineHeight: 15, color: colors.crisis, textAlign: 'right' },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  footNote: { fontSize: 12, color: colors.ink2, textAlign: 'center' },
  error: { fontSize: 12.5, color: colors.danger, textAlign: 'center' },
  send: {
    height: 50,
    borderRadius: radius.lg,
    backgroundColor: colors.crisis,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendPressed: { backgroundColor: '#962C22' },
  sendOff: { backgroundColor: colors.disabled },
  sendLabel: { color: '#fff', fontSize: 15, fontWeight: '700' },
});
