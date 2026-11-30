import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';

import { openRecord } from '@/features/record/openRecord';
import { FindByGrade } from '@/features/students/FindByGrade';

type Params = {
  student?: string;
  name?: string;
  grade?: string;
  classNo?: string;
  number?: string;
  uniform?: string;
  /** "2학년 3반" */
  classroom?: string;
};

/**
 * 기록 탭: 기록할 학생을 고르는 학생 찾기(학년·반)를 바로 보여준다.
 * 앱 안에서는 openRecord() 로 바로 이동하고, `/record?student=…` 같은 주소로 들어오면 한 번 넘긴다.
 */
export default function RecordTab() {
  const params = useLocalSearchParams<Params>();
  const key = JSON.stringify(params);

  useEffect(() => {
    const { student, classroom, name, ...info } = JSON.parse(key) as Params;
    if (!student && !classroom) return;
    router.setParams({
      student: undefined,
      classroom: undefined,
      name: undefined,
      grade: undefined,
      classNo: undefined,
      number: undefined,
      uniform: undefined,
    });
    openRecord(
      student ? { student: { ...info, studentId: student, name: name ?? '학생' } } : { classroom },
    );
  }, [key]);

  return <FindByGrade asTab />;
}
