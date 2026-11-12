import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ChevronLeftIcon, UserIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors } from '@/constants/theme';
import { studentLongLabel, type StudentRef } from './student';

export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/home');
}

/** 기록 화면 상단: 뒤로 · 사진 · 이름 · 학년반번호(체육복 색) · 오른쪽 동작 */
export function StudentHeader({ student, right }: { student: StudentRef; right?: ReactNode }) {
  const info = studentLongLabel(student);
  return (
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={10} onPress={goBack} style={styles.back}>
        <ChevronLeftIcon />
      </Pressable>
      {/* TODO: 학생 사진 API(GET /api/students/{id}/photos/{photo_id}) 연결 */}
      <View style={styles.photo} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <UserIcon size={30} color={colors.ink4} />
      </View>
      <View style={styles.flex} accessible accessibilityLabel={`${student.name} ${info}`}>
        <Text style={styles.name} numberOfLines={1}>
          {student.name}
        </Text>
        {!!info && (
          <View style={styles.infoRow}>
            {student.uniform && <View style={[styles.uniform, { backgroundColor: student.uniform }]} />}
            <Text style={styles.info}>{info}</Text>
          </View>
        )}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 8,
    paddingRight: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  back: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
  photo: {
    width: 40,
    height: 50,
    borderRadius: 6,
    backgroundColor: colors.track,
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  flex: { flex: 1 },
  name: { fontSize: 17, fontWeight: '700' },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  uniform: { width: 10, height: 10, borderRadius: 2 },
  info: { fontSize: 12.5, color: colors.ink2 },
});
