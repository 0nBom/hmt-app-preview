import { router } from 'expo-router';
import { Fragment, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { TextField, type TextInputRef } from '@/components/TextField';
import { DUTIES } from '@/constants/duties';
import { colors } from '@/constants/theme';
import { DutyOption } from '@/features/onboarding/DutyOption';
import {
  CLASS_RANGE,
  GRADE_RANGE,
  isValidClassNo,
  isValidGrade,
  useSubmitDutyRequest,
} from '@/features/onboarding/dutyRequests';
import { useOnboarding } from '@/features/onboarding/OnboardingContext';

/** 직무 신청 1/3: 맡은 직무 선택 (여러 개 가능) */
export default function RoleScreen() {
  const { dutyCodes, toggleDuty, grade, setGrade, classNo, setClassNo, receivesCrisisAlert } =
    useOnboarding();
  const { submit, submitting, error } = useSubmitDutyRequest();
  const [checked, setChecked] = useState(false);
  const classRef = useRef<TextInputRef>(null);

  const homeroom = dutyCodes.includes('HOMEROOM');
  const noDuty = dutyCodes.length === 0;
  const gradeError = checked && homeroom && !isValidGrade(grade);
  const classError = checked && homeroom && !isValidClassNo(classNo);

  const next = () => {
    setChecked(true);
    if (noDuty) return;
    if (homeroom && (!isValidGrade(grade) || !isValidClassNo(classNo))) return;
    // 위기 알림 직무가 있으면 연락처를 받은 뒤 신청한다. 없으면 여기서 바로 신청한다.
    if (receivesCrisisAlert) router.push('/onboarding/contact');
    else submit();
  };

  return (
    <Screen
      progress={{ step: 1, label: '직무 신청' }}
      footer={
        <>
          {error && <Text style={styles.footerError}>{error}</Text>}
          <Button label={submitting ? '신청하는 중…' : '다음'} disabled={submitting} onPress={next} />
        </>
      }
    >
      <Title>맡은 직무를 알려주세요</Title>
      <Description>
        여러 개를 고를 수 있어요. 학교 관리자가 직무별로 확인한 뒤 적용돼요.{'\n'}그전에는 관찰
        기록만 할 수 있어요.
      </Description>

      <View style={styles.options}>
        {DUTIES.map((d) => (
          <Fragment key={d.code}>
            <DutyOption
              duty={d}
              selected={dutyCodes.includes(d.code)}
              onToggle={() => toggleDuty(d.code)}
            />
            {d.code === 'HOMEROOM' && homeroom && (
              <View style={styles.classRow}>
                <View style={styles.flex}>
                  <TextField
                    label="담임 학년"
                    placeholder={`${GRADE_RANGE.min}~${GRADE_RANGE.max}`}
                    keyboardType="number-pad"
                    maxLength={1}
                    value={grade}
                    onChangeText={(v) => setGrade(v.replace(/\D/g, ''))}
                    returnKeyType="next"
                    onSubmitEditing={() => classRef.current?.focus()}
                    error={gradeError ? `${GRADE_RANGE.min}~${GRADE_RANGE.max}학년` : undefined}
                  />
                </View>
                <View style={styles.flex}>
                  <TextField
                    ref={classRef}
                    label="반"
                    placeholder={`${CLASS_RANGE.min}~${CLASS_RANGE.max}`}
                    keyboardType="number-pad"
                    maxLength={2}
                    value={classNo}
                    onChangeText={(v) => setClassNo(v.replace(/\D/g, ''))}
                    error={classError ? `${CLASS_RANGE.min}~${CLASS_RANGE.max}반` : undefined}
                  />
                </View>
              </View>
            )}
          </Fragment>
        ))}
      </View>

      {checked && noDuty && <Text style={styles.error}>직무를 하나 이상 골라주세요.</Text>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  options: { marginTop: 22, gap: 9 },
  classRow: { flexDirection: 'row', gap: 10, marginTop: -12, marginBottom: 6, paddingHorizontal: 4 },
  flex: { flex: 1 },
  error: { fontSize: 11.5, color: colors.danger, marginTop: 10 },
  footerError: { fontSize: 12, color: colors.danger, textAlign: 'center' },
});
