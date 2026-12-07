import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { colors, MAX_APP_WIDTH } from '@/constants/theme';
import { parsePurpose } from '@/features/record/openRecord';
import { StudentSearchBox, StudentSearchResults } from '@/features/students/StudentSearch';

/**
 * 이름 또는 학번으로 학생 찾기 → 고르면 바로 10초 관찰 기록.
 * 동명이인을 구분할 수 있게 학년·반·번호를 함께 보여준다.
 */
export default function StudentSearchScreen() {
  const params = useLocalSearchParams<{ q?: string; purpose?: string }>();
  const purpose = parsePurpose(params.purpose);
  const [query, setQuery] = useState(params.q ?? '');

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        <BackHeader title="학생 검색" />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <StudentSearchBox value={query} onChangeText={setQuery} autoFocus={!params.q} />
          <StudentSearchResults query={query} purpose={purpose} linkToClasses />
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.surface, alignItems: 'center' },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH, backgroundColor: colors.bg },
  body: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 32 },
});
