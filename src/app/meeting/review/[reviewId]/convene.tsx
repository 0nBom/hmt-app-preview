import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { Button, LinkButton } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { Text } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { useStudentNames } from '@/features/crisis/useStudentNames';
import { meetingTime } from '@/features/meetings/format';
import {
  conveneFromSignal,
  fetchParticipants,
  fetchReviewSignal,
  reviewErrorMessage,
  type Participant,
  type ReviewSignal,
} from '@/features/meetings/review';
import { goBack } from '@/features/students/StudentHeader';
import { useAsync } from '@/lib/useAsync';

const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];
const DAYS_AHEAD = 14;
/** 08:00 ~ 18:00, 30분 단위 (분 단위 값) */
const TIMES = Array.from({ length: 21 }, (_, i) => 8 * 60 + i * 30);
const DURATIONS = [
  { min: 30, label: '30분' },
  { min: 60, label: '1시간' },
  { min: 90, label: '1시간 30분' },
  { min: 120, label: '2시간' },
];
const LOCATION_MAX = 200;

const pad = (n: number) => String(n).padStart(2, '0');
const hhmm = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

function startOfDay(offset: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return d;
}

/** 검토 요청으로 회의 일시·장소·참석자를 정해 소집 알림을 보낸다 (학교 관리자) */
export default function ConveneScreen() {
  const { reviewId } = useLocalSearchParams<{ reviewId: string }>();
  const loaded = useAsync(
    `meeting-review-convene:${reviewId}`,
    async () => {
      const [signal, people] = await Promise.all([fetchReviewSignal(reviewId), fetchParticipants()]);
      return { signal, people };
    },
    (e) => reviewErrorMessage(e, '소집 준비 정보를 불러오지 못했어요.'),
  );
  const names = useStudentNames(loaded.state === 'ready' ? [loaded.data.signal.student_id] : []);

  return (
    <View style={styles.outer}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <BackHeader title="회의 소집" subtitle={names[loaded.state === 'ready' ? loaded.data.signal.student_id : '']} />
        {loaded.state === 'ready' ? (
          loaded.data.signal.state === 'CONVOKED' ? (
            <View style={styles.center}>
              <Text style={styles.muted}>이미 이 요청으로 회의를 소집했어요.</Text>
              <LinkButton label="돌아가기" onPress={goBack} />
            </View>
          ) : (
            <Form signal={loaded.data.signal} people={loaded.data.people} />
          )
        ) : (
          <View style={styles.center}>
            {loaded.state === 'error' ? (
              <>
                <Text style={styles.error}>{loaded.message}</Text>
                <LinkButton label="다시 불러오기" onPress={loaded.reload} />
                <LinkButton label="닫기" onPress={goBack} />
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

function Form({ signal, people }: { signal: ReviewSignal; people: Participant[] }) {
  const days = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => startOfDay(i)), []);
  const [day, setDay] = useState(1);
  const [time, setTime] = useState<number | null>(null);
  const [duration, setDuration] = useState(60);
  const [location, setLocation] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // 지난 시각을 고를 수 없게 30초마다 현재 시각을 갱신한다
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const start = time == null ? null : new Date(days[day].getTime() + time * 60_000);
  const startPassed = start != null && start.getTime() <= now;
  const missing = [
    time == null && '시작 시각',
    !location.trim() && '장소',
    picked.size === 0 && '참석자',
  ].filter(Boolean) as string[];
  const ready = missing.length === 0 && !startPassed && !sending;

  const toggle = (id: string, on: boolean) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  const submit = async () => {
    if (!ready || !start) return;
    setSending(true);
    setError(null);
    try {
      await conveneFromSignal(signal, {
        starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + duration * 60_000).toISOString(),
        location: location.trim(),
        participant_ids: [...picked].sort(),
      });
      router.dismissTo('/meeting');
    } catch (e) {
      setError(reviewErrorMessage(e, '소집하지 못했어요. 잠시 뒤 다시 시도해주세요.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView style={styles.flex} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <Text style={styles.section}>날짜</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {days.map((d, i) => (
            <Chip
              key={d.toISOString()}
              label={i === 0 ? '오늘' : i === 1 ? '내일' : `${d.getMonth() + 1}/${d.getDate()}`}
              sub={WEEKDAYS[d.getDay()]}
              on={day === i}
              onPress={() => setDay(i)}
            />
          ))}
        </ScrollView>

        <Text style={styles.section}>시작 시각</Text>
        <View style={styles.grid}>
          {TIMES.map((t) => {
            const passed = days[day].getTime() + t * 60_000 <= now;
            return (
              <Chip key={t} label={hhmm(t)} on={time === t} disabled={passed} onPress={() => setTime(t)} compact />
            );
          })}
        </View>

        <Text style={styles.section}>회의 길이</Text>
        <View style={styles.grid}>
          {DURATIONS.map((d) => (
            <Chip key={d.min} label={d.label} on={duration === d.min} onPress={() => setDuration(d.min)} compact />
          ))}
        </View>

        <TextField
          label="장소"
          placeholder="예: 교무실 옆 소회의실"
          value={location}
          onChangeText={setLocation}
          maxLength={LOCATION_MAX}
          returnKeyType="done"
        />

        <Text style={styles.section}>참석자 {picked.size > 0 ? `${picked.size}명` : ''}</Text>
        <Text style={styles.help}>회의 자료를 볼 수 있는 교직원만 목록에 나와요. 고른 분들께 소집 알림이 가요.</Text>
        <View style={styles.people}>
          {people.length === 0 ? (
            <Text style={styles.muted}>참석할 수 있는 교직원이 없어요.</Text>
          ) : (
            people.map((p) => (
              <Checkbox key={p.user_id} checked={picked.has(p.user_id)} onChange={(on) => toggle(p.user_id, on)} label={p.name} />
            ))
          )}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        {start && (
          <Text style={styles.summary}>
            {meetingTime(start.toISOString())} · {DURATIONS.find((d) => d.min === duration)?.label}
          </Text>
        )}
        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : startPassed ? (
          <Text style={styles.error}>시작 시각이 이미 지났어요. 다른 시각을 골라주세요.</Text>
        ) : missing.length > 0 ? (
          <Text style={styles.muted}>{missing.join(', ')}을(를) 정해주세요.</Text>
        ) : null}
        <Button label={sending ? '소집하는 중…' : '소집 알림 보내기'} onPress={submit} disabled={!ready} />
      </View>
    </KeyboardAvoidingView>
  );
}

function Chip({
  label,
  sub,
  on,
  disabled,
  compact,
  onPress,
}: {
  label: string;
  sub?: string;
  on: boolean;
  disabled?: boolean;
  compact?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected: on, disabled }}
      accessibilityLabel={sub ? `${label} ${sub}요일` : label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        compact && styles.chipCompact,
        on && styles.chipOn,
        disabled && styles.chipOff,
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.chipLabel, on && styles.chipLabelOn, disabled && styles.chipLabelOff]}>{label}</Text>
      {sub && <Text style={[styles.chipSub, on && styles.chipLabelOn]}>{sub}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  outer: { flex: 1, alignItems: 'center', backgroundColor: colors.surface },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  flex: { flex: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  error: { fontSize: 13, color: colors.danger, textAlign: 'center' },
  muted: { fontSize: 13, color: colors.ink3, textAlign: 'center' },
  pressed: { opacity: 0.6 },

  body: { padding: 16, gap: 10, paddingBottom: 24 },
  section: { fontSize: 14, fontWeight: '700', marginTop: 6 },
  help: { fontSize: 12.5, color: colors.ink3, marginTop: -4 },
  chips: { gap: 8, paddingRight: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minWidth: 56,
    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipCompact: { minWidth: 64, minHeight: 40, justifyContent: 'center' },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipOff: { backgroundColor: colors.bg },
  chipLabel: { fontSize: 14, fontWeight: '600' },
  chipLabelOn: { color: '#fff' },
  chipLabelOff: { color: colors.ink4 },
  chipSub: { fontSize: 11.5, color: colors.ink3, marginTop: 2 },
  people: {
    gap: 14,
    padding: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
  },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 8,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  summary: { fontSize: 13.5, fontWeight: '700', textAlign: 'center' },
});
