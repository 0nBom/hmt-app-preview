import { router } from 'expo-router';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { ChevronRightIcon, SearchIcon, UserIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';
import { openRecord, type PickPurpose } from '@/features/record/openRecord';
import { fetchGradeColor, type StudentHit } from '@/features/students/api';
import { studentErrorMessage } from '@/features/students/errors';
import { useStudentSearch } from '@/features/students/useStudentSearch';

/**
 * 이름 또는 학번 검색창. `/find/search` 화면과 학생 찾기(기록 탭) 위쪽에서 같이 쓴다.
 */
export function StudentSearchBox(props: Omit<TextInputProps, 'style'>) {
  return (
    <View style={styles.search}>
      <SearchIcon />
      <TextInput
        style={styles.searchInput}
        placeholder="이름 또는 학번 (예: 20312)"
        placeholderTextColor={colors.ink4}
        accessibilityLabel="이름 또는 학번으로 찾기"
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        {...props}
      />
    </View>
  );
}

/**
 * 검색 결과 목록. 학생을 고르면 purpose 에 따라 10초 관찰 기록 / 위기 신호 알리기로 간다.
 * 동명이인을 구분할 수 있게 학년·반·번호를 함께 보여준다.
 * 서버에서 50명씩 찾아 오고, 더 있으면 아래 [더 보기]로 이어 받는다.
 * 부모가 ScrollView 라서 FlatList 대신 map 으로 그린다(한 번에 늘어나는 수가 50명).
 */
export function StudentSearchResults({
  query,
  purpose = 'record',
  linkToClasses = false,
}: {
  query: string;
  purpose?: PickPurpose;
  /** 결과가 없을 때 학년·반 화면으로 가는 링크를 보여줄지 (`/find/search` 처럼 학년·반이 안 보이는 화면) */
  linkToClasses?: boolean;
}) {
  const results = useStudentSearch(query);
  const hits = results.hits;

  if (!query.trim()) return null;
  if (results.loading) return <ActivityIndicator style={styles.loading} color={colors.primary} />;
  if (results.error) {
    return <Text style={styles.error}>{studentErrorMessage(results.error, '학생 목록을 불러오지 못했어요.')}</Text>;
  }
  if (hits.length === 0 && !results.hasMore) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyText}>찾는 학생이 없어요.</Text>
        {linkToClasses ? (
          <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/find', params: purpose === 'crisis' ? { purpose } : {} })} hitSlop={8}>
            <Text style={styles.emptyLink}>학년·반에서 찾기</Text>
          </Pressable>
        ) : (
          <Text style={styles.emptyHint}>검색어를 지우고 체육복 색·반으로 찾아보세요.</Text>
        )}
      </View>
    );
  }
  return (
    <View style={styles.list}>
      <Text style={styles.count}>{results.hasMore ? `${hits.length}명 넘게 찾았어요` : `${hits.length}명`}</Text>
      {hits.map((s) => (
        <Row key={s.id} student={s} purpose={purpose} />
      ))}
      {results.moreError && (
        <Text style={styles.error}>{studentErrorMessage(results.moreError, '다음 학생을 불러오지 못했어요.')}</Text>
      )}
      {results.hasMore && (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy: results.loadingMore, disabled: results.loadingMore }}
          disabled={results.loadingMore}
          onPress={results.more}
          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
        >
          {results.loadingMore ? (
            <ActivityIndicator color={colors.primary} />
          ) : (
            <Text style={styles.moreText}>더 보기</Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

function Row({ student: s, purpose }: { student: StudentHit; purpose: PickPurpose }) {
  const where = `${s.grade}학년 ${s.classNo}반 ${s.number}번`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${where}. ${purpose === 'crisis' ? '위기 신호 알리기' : '기록하기'}`}
      onPress={async () => {
        // 체육복 색은 학교 설정을 한 번 받아 두고 쓴다. 못 받으면 색 없이 넘어간다
        const uniform = await fetchGradeColor(s.grade).catch(() => undefined);
        openRecord({
          purpose,
          student: {
            studentId: s.id,
            name: s.name,
            grade: String(s.grade),
            classNo: String(s.classNo),
            number: String(s.number),
            ...(uniform && { uniform }),
          },
        });
      }}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.avatar}>
        <UserIcon size={20} color={colors.blue} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.name}>{s.name}</Text>
        <Text style={styles.where}>{where}</Text>
      </View>
      <ChevronRightIcon />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  search: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  searchInput: { flex: 1, height: '100%', fontSize: 15, color: colors.ink },
  loading: { marginTop: 32 },
  error: { marginTop: 20, fontSize: 13, color: colors.danger },
  list: { paddingTop: 12, gap: 8 },
  count: { fontSize: 12, color: colors.ink3, marginBottom: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.6 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blueSoft,
  },
  rowText: { flex: 1 },
  name: { fontSize: 15, fontWeight: '600' },
  where: { fontSize: 12.5, color: colors.ink2, marginTop: 2 },
  empty: { alignItems: 'center', gap: 6, paddingTop: 32 },
  emptyText: { fontSize: 13, color: colors.ink2 },
  emptyHint: { fontSize: 12, color: colors.ink3 },
  emptyLink: { fontSize: 13, fontWeight: '700', color: colors.primary },
  more: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  moreText: { fontSize: 14, fontWeight: '600', color: colors.ink2 },
});
