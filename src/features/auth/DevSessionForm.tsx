import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { TextField } from '@/components/TextField';
import { colors, radius } from '@/constants/theme';
import type { DevSessionInput } from './api';

/** 서버 DevSessionRequest 와 같은 규칙 (hmt-local-backend dev_cloud.py) */
const SCHOOL_ID = /^[A-Za-z0-9_-]{1,80}$/;
const optionalInt = (v: string, min: number, max: number) =>
  v === '' || (/^\d+$/.test(v) && Number(v) >= min && Number(v) <= max);

/**
 * 개발 전용 로그인(isDevSession). hmt-web-preview 의 "개발용 세션 시작"과 같은 입력을 받는다.
 * 웹에서 명렬표를 올릴 때 쓴 학교 코드·학년도를 넣으면 같은 학생 목록을 본다.
 */
export function DevSessionForm({
  busy,
  error,
  notice,
  onStart,
}: {
  busy: boolean;
  error: string | null;
  notice: string | null;
  onStart: (input: DevSessionInput) => void;
}) {
  const [schoolId, setSchoolId] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [grade, setGrade] = useState('');
  const [classroom, setClassroom] = useState('');
  const [tried, setTried] = useState(false);

  const errors = {
    schoolId: !SCHOOL_ID.test(schoolId) ? '영문·숫자·밑줄·하이픈 1~80자로 입력해주세요.' : undefined,
    year: !/^\d{4}$/.test(year) || Number(year) < 2000 || Number(year) > 2100 ? '2000~2100 사이의 학년도예요.' : undefined,
    grade: !optionalInt(grade, 1, 12) ? '1~12 사이로 넣거나 비워주세요.' : undefined,
    classroom: !optionalInt(classroom, 1, 99) ? '1~99 사이로 넣거나 비워주세요.' : undefined,
  };
  const shown: Partial<typeof errors> = tried ? errors : {};

  const submit = () => {
    setTried(true);
    if (Object.values(errors).some(Boolean)) return;
    onStart({
      school_id: schoolId,
      year: Number(year),
      ...(grade ? { grade: Number(grade) } : {}),
      ...(classroom ? { classroom: Number(classroom) } : {}),
    });
  };

  return (
    <Screen
      footer={
        <>
          {error && (
            <Text style={styles.footerError} accessibilityRole="alert">
              {error}
            </Text>
          )}
          <Button label={busy ? '세션을 만드는 중…' : '개발용 세션 시작'} disabled={busy} onPress={submit} />
        </>
      }
    >
      <Title>개발용 세션으로 시작</Title>
      <Description>
        웹 시안(hmt-web-preview)과 같은 로컬 서버에 세션을 만들어요. 웹에서 명렬표를 올린 학교 코드와 학년도를
        넣으면 같은 학생이 보여요.
      </Description>
      {notice && (
        <View style={styles.ok}>
          <Text style={styles.okText}>{notice}</Text>
        </View>
      )}
      <View style={styles.warn}>
        <Text style={styles.warnText}>
          인증 없이 만드는 개발 전용 세션이에요. 개발 빌드에서만 보이고 운영에서는 쓰지 않아요.
        </Text>
      </View>
      <TextField
        label="학교 코드"
        placeholder="school-a"
        autoCapitalize="none"
        autoCorrect={false}
        maxLength={80}
        value={schoolId}
        onChangeText={(v) => setSchoolId(v.trim())}
        error={shown.schoolId}
      />
      <TextField
        label="학년도"
        keyboardType="number-pad"
        maxLength={4}
        value={year}
        onChangeText={(v) => setYear(v.trim())}
        error={shown.year}
      />
      <TextField
        label="학년 (선택)"
        keyboardType="number-pad"
        maxLength={2}
        value={grade}
        onChangeText={(v) => setGrade(v.trim())}
        error={shown.grade}
      />
      <TextField
        label="반 (선택)"
        keyboardType="number-pad"
        maxLength={2}
        value={classroom}
        onChangeText={(v) => setClassroom(v.trim())}
        returnKeyType="go"
        onSubmitEditing={submit}
        error={shown.classroom}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  footerError: { fontSize: 12, color: colors.danger, textAlign: 'center' },
  warn: { backgroundColor: colors.blueSoft, borderRadius: radius.lg, padding: 14, marginTop: 16 },
  warnText: { fontSize: 12, lineHeight: 18, color: colors.blueBody },
  ok: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, marginTop: 16 },
  okText: { fontSize: 12.5, lineHeight: 18, color: colors.primaryInk },
});
