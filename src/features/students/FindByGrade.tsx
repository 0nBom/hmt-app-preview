import { Image } from 'expo-image';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { parsePurpose, type PickPurpose } from '@/features/record/openRecord';
import { CrisisPickNotice } from '@/features/students/CrisisPickNotice';
import { StudentSearchBox, StudentSearchResults } from '@/features/students/StudentSearch';
import { fetchClasses, fetchGrades, STUDENT_PHOTOS_AVAILABLE } from '@/features/students/api';
import type { ClassRoom, Grade } from '@/features/students/types';
import { studentErrorMessage } from '@/features/students/errors';
import { useAsync } from '@/features/students/useAsync';

const SHIRT_LIGHT = require('../../../assets/icons/shirt-white.svg');
const SHIRT_DARK = require('../../../assets/icons/shirt-dark.svg');
const CHECK = require('../../../assets/icons/check-white.svg');

/**
 * 학생 찾기 1단계: 이름·학번 검색, 또는 체육복·명찰 색(학년) → 반.
 * `/find` 화면과 하단 "기록" 탭이 같이 쓴다. 탭에서는 뒤로 버튼 없이 보여준다.
 * 검색어를 넣으면 그동안은 학년·반 고르기 대신 검색 결과를 보여준다.
 */
/** notice: 맨 위 안내(기록 탭에서 쓰기 권한이 없을 때 등) */
export function FindByGrade({ asTab = false, notice }: { asTab?: boolean; notice?: string }) {
  const params = useLocalSearchParams<{ grade?: string; purpose?: string }>();
  const purpose = parsePurpose(params.purpose);
  const grades = useAsync(fetchGrades, []);
  const [picked, setSelected] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const searching = query.trim().length > 0;
  const selected = picked ?? (params.grade ? Number(params.grade) : null);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        <BackHeader
          title={purpose === 'crisis' ? '위기 신호를 알릴 학생 찾기' : asTab ? '기록할 학생 찾기' : '학생 찾기'}
          showBack={!asTab}
        />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {notice && (
            <View style={styles.notice} accessibilityLiveRegion="polite">
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          )}
          {purpose === 'crisis' && (
            <View style={styles.crisisNotice}>
              <CrisisPickNotice />
            </View>
          )}
          <StudentSearchBox value={query} onChangeText={setQuery} placeholder="이름 또는 학번으로 찾기" />
          {searching ? (
            <StudentSearchResults query={query} purpose={purpose} />
          ) : (
            <View style={styles.byColor}>
              <Text style={styles.title} accessibilityRole="header">
                체육복이나 명찰 색을 골라주세요
              </Text>
              <Text style={styles.desc}>색은 입학년도에 묶여 있어서 학년이 올라가도 그대로 따라가요.</Text>

              <View style={styles.grades}>
                {grades.loading && !grades.data && <ActivityIndicator color={colors.primary} />}
                {grades.error && (
                  <Text style={styles.error}>
                    {studentErrorMessage(grades.error, '학년 정보를 불러오지 못했어요.')}
                  </Text>
                )}
                {grades.data?.length === 0 && (
                  <Text style={styles.empty}>
                    볼 수 있는 학생이 아직 없어요.{'\n'}학교 관리자에게 학생 목록 권한을 확인해주세요.
                  </Text>
                )}
                {grades.data?.map((g) => (
                  <GradeCard
                    key={g.grade}
                    grade={g}
                    selected={selected === g.grade}
                    onPress={() => setSelected(g.grade)}
                  />
                ))}
              </View>

              {selected !== null && <ClassGrid grade={selected} purpose={purpose} />}
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

function GradeCard({ grade, selected, onPress }: { grade: Grade; selected: boolean; onPress: () => void }) {
  const ink = grade.onColor === 'light' ? '#fff' : colors.ink;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={[`${grade.grade}학년`, `${grade.admissionYear} 입학`, grade.colorName].filter(Boolean).join(', ')}
      onPress={onPress}
      style={({ pressed }) => [
        styles.gradeCard,
        { backgroundColor: grade.color, borderColor: selected ? colors.ink : grade.color },
        pressed && styles.pressed,
      ]}
    >
      <Image source={grade.onColor === 'light' ? SHIRT_LIGHT : SHIRT_DARK} style={styles.shirt} />
      <View style={styles.gradeText}>
        <Text style={[styles.gradeTitle, { color: ink }]}>{grade.grade}학년</Text>
        <Text style={[styles.gradeSub, { color: ink }]}>
          {grade.colorName ? `${grade.admissionYear} 입학, ${grade.colorName}` : `${grade.admissionYear} 입학`}
        </Text>
      </View>
      {selected && <Image source={CHECK} style={styles.check} />}
    </Pressable>
  );
}

function ClassGrid({ grade, purpose }: { grade: number; purpose: PickPurpose }) {
  const classes = useAsync(() => fetchClasses(grade), [grade]);

  return (
    <View style={styles.classSection}>
      <View style={styles.classHead}>
        <Text style={styles.classTitle} accessibilityRole="header">
          {grade}학년 반·학과
        </Text>
        <Text style={styles.classHint}>
          {STUDENT_PHOTOS_AVAILABLE ? '반을 누르면 사진이 나와요' : '반을 누르면 학생 명단이 나와요'}
        </Text>
      </View>
      {classes.error && (
        <Text style={styles.error}>{studentErrorMessage(classes.error, '반 목록을 불러오지 못했어요.')}</Text>
      )}
      <View style={styles.classGrid}>
        {classes.data?.map((c) => (
          <ClassButton key={c.classNo} room={c} purpose={purpose} />
        ))}
      </View>
    </View>
  );
}

function ClassButton({ room, purpose }: { room: ClassRoom; purpose: PickPurpose }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${room.classNo}반 ${room.department} ${STUDENT_PHOTOS_AVAILABLE ? '사진' : '명단'} 보기`.replace(/\s+/g, ' ')}
      onPress={() =>
        router.push({
          pathname: '/find/[grade]/[classNo]',
          params: {
            grade: String(room.grade),
            classNo: String(room.classNo),
            ...(purpose === 'crisis' && { purpose }),
          },
        })
      }
      style={({ pressed }) => [styles.classBtn, pressed && styles.classBtnPressed]}
    >
      <Text style={styles.classNo}>{room.classNo}반</Text>
      {!!room.department && (
        <Text style={styles.department} numberOfLines={1}>
          {room.department}
        </Text>
      )}
    </Pressable>
  );
}

const GAP = 8;

const styles = StyleSheet.create({
  notice: { backgroundColor: colors.blueSoft, borderRadius: radius.md, padding: 12, marginBottom: 12 },
  noticeText: { fontSize: 12.5, lineHeight: 18, color: colors.blueInk },
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 21, paddingBottom: 32 },

  crisisNotice: { marginBottom: 16 },
  byColor: { marginTop: 28 },
  title: { fontSize: 20, lineHeight: 28, fontWeight: '700', letterSpacing: -0.5 },
  desc: { fontSize: 13, lineHeight: 20, color: colors.ink2, marginTop: 8 },
  empty: { fontSize: 13, lineHeight: 20, color: colors.ink2, textAlign: 'center', paddingVertical: 24 },
  error: { fontSize: 13, color: colors.danger },

  grades: { marginTop: 40, gap: 10 },
  gradeCard: {
    height: 76,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 3,
  },
  pressed: { opacity: 0.85 },
  shirt: { width: 36, height: 36 },
  gradeText: { flex: 1, marginLeft: 14 },
  gradeTitle: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  gradeSub: { fontSize: 13, lineHeight: 18, opacity: 0.9, marginTop: 3 },
  check: { width: 24, height: 24, marginRight: 2 },

  classSection: { marginTop: 20 },
  classHead: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  classTitle: { fontSize: 15, lineHeight: 21, fontWeight: '600' },
  classHint: { fontSize: 12, lineHeight: 17, color: colors.ink2 },
  classGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  classBtn: {
    width: `${(100 - 2 * 2.4) / 3}%`,
    flexGrow: 1,
    height: 66,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
  },
  classBtnPressed: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
  classNo: { fontSize: 17, lineHeight: 24, fontWeight: '700' },
  department: { fontSize: 11, lineHeight: 15, color: colors.ink2, marginTop: 1 },
});
