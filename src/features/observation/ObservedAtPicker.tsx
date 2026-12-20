import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';
import { Pill } from './Choice';
import { dayLabel, seoul, seoulTime, whenLabel } from './time';

/** 고를 수 있는 날짜: 오늘부터 이만큼 전까지 (서버는 이번 학적 시작일 이후면 받는다) */
const DAYS_BACK = 6;
const MINUTE_STEP = 5;

type Props = {
  /** 직접 고른 관찰 시각(ISO). null 이면 새 기록은 '지금', 고치기는 기존 시각 그대로다. */
  value: string | null;
  onChange: (iso: string | null) => void;
  /** 고치기일 때 원래 관찰 시각. 있으면 첫 선택지가 '그대로'가 된다. */
  current?: string | null;
};

/**
 * 관찰 시각 고르기. 오전에 본 일을 오후에 쓰는 경우처럼 본 시각과 쓰는 시각이 다를 때 쓴다.
 * 네이티브 날짜 선택기 없이 날짜 알약 + 시·분 버튼으로 고른다. 지금보다 늦은 시각은 고를 수 없다.
 */
export function ObservedAtPicker({ value, onChange, current }: Props) {
  // 현재 시각은 렌더가 아니라 누를 때 다시 잰다
  const [now, setNow] = useState(Date.now);
  const custom = value != null;

  const pick = (iso: string) => {
    const t = Date.now();
    setNow(t);
    // 지금보다 늦으면 지금(분 단위 내림)으로, 고를 수 있는 첫날보다 이르면 그날 0시로 맞춘다
    const latest = Math.floor(t / 60_000) * 60_000;
    const earliest = Date.parse(seoulTime(DAYS_BACK, 0, 0, t));
    onChange(new Date(Math.max(earliest, Math.min(Date.parse(iso), latest))).toISOString());
  };

  const start = () => {
    const t = Date.now();
    setNow(t);
    const base = current ?? new Date(t).toISOString();
    const p = seoul(base);
    // 5분 단위로 내려서 시작한다
    pick(seoulTime(seoul(t).day - p.day, p.hh, p.mm - (p.mm % MINUTE_STEP), t));
  };

  const parts = value ? seoul(value) : null;
  const daysAgo = parts ? seoul(now).day - parts.day : 0;
  const shift = (days: number, minutes: number) => {
    if (!parts) return;
    pick(seoulTime(daysAgo + days, parts.hh, parts.mm + minutes, now));
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.pills} accessibilityRole="radiogroup">
        <Pill
          label={current ? '그대로' : '지금'}
          accessibilityLabel={current ? `관찰 시각 그대로, ${whenLabel(current, now)}` : '관찰 시각 지금'}
          selected={!custom}
          onPress={() => onChange(null)}
        />
        <Pill label="시각 고르기" accessibilityLabel="관찰 시각 직접 고르기" selected={custom} onPress={() => !custom && start()} />
      </View>

      {!custom ? (
        <Text style={styles.hint}>
          {current ? `${whenLabel(current, now)}에 본 일로 남아 있어요` : '앞서 본 일을 지금 쓴다면 본 시각을 골라주세요'}
        </Text>
      ) : (
        parts && (
          <View style={styles.panel}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.days}>
              {Array.from({ length: DAYS_BACK + 1 }, (_, i) => {
                const label = dayLabel(seoulTime(i, 12, 0, now), now);
                return (
                  <Pill
                    key={i}
                    label={label}
                    accessibilityLabel={`관찰 날짜 ${label}`}
                    selected={daysAgo === i}
                    onPress={() => shift(i - daysAgo, 0)}
                  />
                );
              })}
            </ScrollView>
            <View style={styles.clock}>
              <Stepper unit="시" value={parts.hh} onMinus={() => shift(0, -60)} onPlus={() => shift(0, 60)} />
              <Text style={styles.colon}>:</Text>
              <Stepper
                unit="분"
                value={parts.mm}
                onMinus={() => shift(0, -(parts.mm % MINUTE_STEP || MINUTE_STEP))}
                onPlus={() => shift(0, MINUTE_STEP - (parts.mm % MINUTE_STEP))}
              />
            </View>
            <Text style={styles.hint} accessibilityLiveRegion="polite">
              {whenLabel(value, now)}에 본 일로 기록해요 · 저장 시각은 따로 남아요
            </Text>
          </View>
        )
      )}
    </View>
  );
}

function Stepper({ unit, value, onMinus, onPlus }: { unit: string; value: number; onMinus: () => void; onPlus: () => void }) {
  return (
    <View style={styles.stepper}>
      <StepButton label="−" accessibilityLabel={`${unit} 빼기`} onPress={onMinus} />
      <Text style={styles.stepValue} accessibilityLabel={`${value}${unit}`}>
        {String(value).padStart(2, '0')}
      </Text>
      <StepButton label="+" accessibilityLabel={`${unit} 더하기`} onPress={onPlus} />
    </View>
  );
}

function StepButton({ label, accessibilityLabel, onPress }: { label: string; accessibilityLabel: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [styles.step, pressed && styles.stepPressed]}
    >
      <Text style={styles.stepLabel}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 8 },
  pills: { flexDirection: 'row', gap: 6 },
  hint: { fontSize: 12, color: colors.ink3 },
  panel: {
    gap: 10,
    padding: 10,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  days: { gap: 6 },
  clock: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  colon: { fontSize: 20, fontWeight: '700' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  step: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepPressed: { backgroundColor: colors.bg },
  stepLabel: { fontSize: 18, fontWeight: '600', color: colors.ink2 },
  stepValue: { minWidth: 34, textAlign: 'center', fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
