import { Image } from 'expo-image';
import { useLocalSearchParams } from 'expo-router';
import { memo, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { openRecord, parsePurpose } from '@/features/record/openRecord';
import { CrisisPickNotice } from '@/features/students/CrisisPickNotice';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH } from '@/constants/theme';
import { fetchClassRoster } from '@/features/students/api';
import type { Student } from '@/features/students/types';
import { studentErrorMessage } from '@/features/students/errors';
import { useAsync } from '@/features/students/useAsync';
import { usePreventCapture } from '@/features/students/usePreventCapture';

const SEARCH = require('../../../../assets/icons/search.svg');
const SHIELD = require('../../../../assets/icons/shield.svg');
const PERSON = require('../../../../assets/icons/person-placeholder.svg');

const COLUMNS = 4;
const SIDE = 16;
const GAP = 8;
const PHOTO_RATIO = 84 / 111;

/** 학생 찾기 2단계: 반 학생을 사진으로 보고 고르기 */
export default function ClassPhotosScreen() {
  usePreventCapture();

  const params = useLocalSearchParams<{ grade: string; classNo: string; purpose?: string }>();
  const purpose = parsePurpose(params.purpose);
  const grade = Number(params.grade);
  const classNo = Number(params.classNo);
  const roster = useAsync(() => fetchClassRoster(grade, classNo), [grade, classNo]);

  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');

  const { width } = useWindowDimensions();
  const cardWidth = (Math.min(width, MAX_APP_WIDTH) - SIDE * 2 - GAP * (COLUMNS - 1)) / COLUMNS;

  const students = useMemo(() => {
    const list = roster.data?.students ?? [];
    const q = query.trim();
    if (!q) return list;
    return list.filter((s) => s.name.includes(q) || String(s.number) === q);
  }, [roster.data, query]);

  const r = roster.data;
  const hasPhotos = !!r?.students.some((s) => s.photoUrl);

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.frame}>
        <View style={[styles.colorBar, { backgroundColor: r?.gradeColor ?? colors.primary }]} />
        <BackHeader
          title={`${grade}학년 ${classNo}반`}
          subtitle={r ? [r.department, `${r.students.length}명`].filter(Boolean).join(' · ') : ' '}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={searching ? '검색 닫기' : '이름·번호로 찾기'}
              hitSlop={12}
              onPress={() => {
                setSearching((v) => !v);
                setQuery('');
              }}
              style={({ pressed }) => pressed && styles.pressed}
            >
              <Image source={SEARCH} style={styles.headerIcon} />
            </Pressable>
          }
        />

        {searching && (
          <View style={styles.searchRow}>
            <TextInput
              autoFocus
              value={query}
              onChangeText={setQuery}
              placeholder="이름 또는 번호"
              placeholderTextColor={colors.ink4}
              style={styles.searchInput}
              returnKeyType="search"
              accessibilityLabel="이름 또는 번호로 찾기"
            />
          </View>
        )}

        {purpose === 'crisis' && (
          <View style={styles.crisisNotice}>
            <CrisisPickNotice />
          </View>
        )}

        {/* 사진이 실제로 있을 때만 사진 안내를 한다 (KAN-58) */}
        {hasPhotos && (
          <View style={styles.notice}>
            <Image source={SHIELD} style={styles.noticeIcon} />
            <Text style={styles.noticeText}>사진은 앱 안에서만 보여요. 저장과 캡처가 막혀 있어요</Text>
          </View>
        )}

        {roster.loading && !r ? (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        ) : roster.error ? (
          <Text style={styles.error}>{studentErrorMessage(roster.error, '학생 명단을 불러오지 못했어요.')}</Text>
        ) : (
          <FlatList
            data={students}
            keyExtractor={(s) => s.id}
            numColumns={COLUMNS}
            columnWrapperStyle={styles.row}
            contentContainerStyle={styles.grid}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <StudentCard
                student={item}
                width={cardWidth}
                onPress={() =>
                  // 관찰 기록 저장은 학년·반·번호·이름으로 학생을 찾으므로 모두 넘긴다
                  openRecord({
                    purpose,
                    student: {
                      studentId: item.id,
                      name: item.name,
                      grade: String(grade),
                      classNo: String(classNo),
                      number: String(item.number),
                      ...(r?.gradeColor && { uniform: r.gradeColor }),
                    },
                  })
                }
              />
            )}
            ListEmptyComponent={<Text style={styles.empty}>찾는 학생이 없어요.</Text>}
          />
        )}

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {hasPhotos ? '얼굴을 누르면' : '학생을 누르면'} 바로{' '}
            {purpose === 'crisis' ? '위기 신호 알리기로' : '기록 화면으로'} 넘어가요
          </Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const StudentCard = memo(function StudentCard({
  student,
  width,
  onPress,
}: {
  student: Student;
  width: number;
  onPress: () => void;
}) {
  // 사진이 없는 학생은 서버가 404 를 준다. 그때는 기본 그림으로 바꾼다
  const [photoFailed, setPhotoFailed] = useState(false);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${student.number}번 ${student.name} 기록하기`}
      onPress={onPress}
      style={({ pressed }) => [{ width }, pressed && styles.pressed]}
    >
      <View style={[styles.photo, { width, height: width / PHOTO_RATIO }]}>
        {student.photoUrl && !photoFailed ? (
          <Image
            source={{ uri: student.photoUrl }}
            onError={() => setPhotoFailed(true)}
            style={StyleSheet.absoluteFill}
            contentFit="cover"
            // 학생 사진은 기기 디스크에 남기지 않는다
            cachePolicy="memory"
            transition={150}
          />
        ) : (
          <Image source={PERSON} style={styles.placeholder} />
        )}
      </View>
      <Text style={styles.label} numberOfLines={1}>
        <Text style={styles.number}>{student.number}</Text> {student.name}
      </Text>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  pressed: { opacity: 0.6 },

  colorBar: { height: 6 },
  headerIcon: { width: 22, height: 22 },

  searchRow: {
    paddingHorizontal: SIDE,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  searchInput: {
    height: 40,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.ink,
    backgroundColor: colors.bg,
    borderRadius: 8,
  },

  notice: {
    height: 37,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 20,
    backgroundColor: colors.blueSoft,
  },
  noticeIcon: { width: 14, height: 14 },
  noticeText: { fontSize: 12, lineHeight: 17, color: colors.blueInk },

  crisisNotice: { paddingHorizontal: SIDE, paddingTop: 12 },
  loading: { marginTop: 40 },
  error: { margin: 20, fontSize: 13, color: colors.danger },
  empty: { marginTop: 24, textAlign: 'center', fontSize: 13, color: colors.ink2 },

  grid: { paddingHorizontal: SIDE, paddingTop: 16, paddingBottom: 16, gap: 14 },
  row: { gap: GAP },
  photo: {
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: colors.photoBg,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  placeholder: { width: 56, height: 56 },
  label: { marginTop: 3, fontSize: 12, lineHeight: 17, textAlign: 'center' },
  number: { fontWeight: '700' },

  footer: {
    height: 48,
    alignItems: 'center',
    paddingTop: 11,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  footerText: { fontSize: 12, lineHeight: 17, color: colors.ink2 },
});
