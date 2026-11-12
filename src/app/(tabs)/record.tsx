import { router, useFocusEffect, useLocalSearchParams, type Href } from 'expo-router';
import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';

type Params = {
  /** PR #3 사진 화면이 넘기는 학생 id */
  student?: string;
  name?: string;
  grade?: string;
  classNo?: string;
  number?: string;
  uniform?: string;
  /** 홈 "내 수업 반", 내 기록 "같은 반 다른 학생": "2학년 3반" */
  classroom?: string;
};

/** PR #3 학생 찾기 경로. 머지 전에는 라우트 타입이 없어 문자열로 만든다. */
function findHref(classroom?: string): Href {
  const m = classroom?.match(/^(\d+)학년 (\d+)반$/);
  return (m ? `/find/${m[1]}/${m[2]}` : '/find') as Href;
}

/**
 * 기록 탭: 화면이 따로 없고 들어오면 바로 넘긴다.
 * - 학생이 정해져 있으면(`/record?student=<id>`) 10초 관찰 기록으로
 * - 반이 정해져 있으면 그 반 학생 사진으로
 * - 아니면 학생 찾기(학년·반 선택)로
 *
 * 탭 위에 바로 쌓으면 뒤로 갔을 때 다시 이 탭이 포커스되어 또 넘기므로,
 * 먼저 홈 탭으로 돌려놓고 그 위에 쌓는다. 뒤로 가면 홈이 보인다.
 */
export default function RecordTab() {
  // 객체는 렌더마다 새로 만들어지므로 내용(문자열)으로 비교한다
  const key = JSON.stringify(useLocalSearchParams<Params>());

  useFocusEffect(
    useCallback(() => {
      const { student, classroom, ...info } = JSON.parse(key) as Params;
      router.navigate('/home');
      if (student) {
        router.push({
          pathname: '/observation/[studentId]',
          params: { ...info, studentId: student, name: info.name ?? '학생' },
        });
      } else {
        router.push(findHref(classroom));
      }
    }, [key]),
  );

  return <View style={styles.blank} />;
}

const styles = StyleSheet.create({
  blank: { flex: 1, backgroundColor: colors.bg },
});
