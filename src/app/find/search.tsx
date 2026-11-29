import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { ChevronRightIcon, SearchIcon, UserIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius } from '@/constants/theme';
import { openRecord } from '@/features/record/openRecord';
import { searchStudents, type StudentHit } from '@/features/students/api';
import { studentErrorMessage } from '@/features/students/errors';
import { useAsync } from '@/features/students/useAsync';

/**
 * 이름 또는 학번으로 학생 찾기 → 고르면 바로 10초 관찰 기록.
 * 동명이인을 구분할 수 있게 학년·반·번호를 함께 보여준다.
 */
export default function StudentSearchScreen() {
  const params = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(params.q ?? '');
  const q = query.trim();
  const results = useAsync(() => searchStudents(q), [q]);
  const hits = results.data ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        <BackHeader title="학생 검색" />
        <View style={styles.searchWrap}>
          <View style={styles.search}>
            <SearchIcon />
            <TextInput
              style={styles.searchInput}
              value={query}
              onChangeText={setQuery}
              placeholder="이름 또는 학번 (예: 20312)"
              placeholderTextColor={colors.ink4}
              accessibilityLabel="이름 또는 학번으로 찾기"
              autoFocus={!params.q}
              autoCorrect={false}
              returnKeyType="search"
            />
          </View>
        </View>

        {q && results.loading && !results.data ? (
          <ActivityIndicator style={styles.loading} color={colors.primary} />
        ) : results.error ? (
          <Text style={styles.error}>{studentErrorMessage(results.error, '학생 목록을 불러오지 못했어요.')}</Text>
        ) : (
          <FlatList
            data={hits}
            keyExtractor={(s) => s.id}
            contentContainerStyle={styles.list}
            keyboardShouldPersistTaps="handled"
            ListHeaderComponent={
              q && hits.length > 0 ? <Text style={styles.count}>{hits.length}명</Text> : undefined
            }
            renderItem={({ item }) => <Row student={item} />}
            ListEmptyComponent={
              q ? (
                <View style={styles.empty}>
                  <Text style={styles.emptyText}>찾는 학생이 없어요.</Text>
                  <Pressable accessibilityRole="button" onPress={() => router.push('/find')} hitSlop={8}>
                    <Text style={styles.emptyLink}>학년·반에서 찾기</Text>
                  </Pressable>
                </View>
              ) : undefined
            }
          />
        )}
      </View>
    </SafeAreaView>
  );
}

function Row({ student: s }: { student: StudentHit }) {
  const where = `${s.grade}학년 ${s.classNo}반 ${s.number}번`;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${s.name}, ${where}. 기록하기`}
      onPress={() =>
        openRecord({
          student: {
            studentId: s.id,
            name: s.name,
            grade: String(s.grade),
            classNo: String(s.classNo),
            number: String(s.number),
          },
        })
      }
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
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  searchWrap: { paddingHorizontal: 20, paddingTop: 16 },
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
  searchInput: { flex: 1, fontSize: 15, color: colors.ink },
  loading: { marginTop: 32 },
  error: { margin: 20, fontSize: 13, color: colors.danger },
  list: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 32, gap: 8 },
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
  empty: { alignItems: 'center', gap: 10, paddingTop: 32 },
  emptyText: { fontSize: 13, color: colors.ink2 },
  emptyLink: { fontSize: 13, fontWeight: '700', color: colors.primary },
});
