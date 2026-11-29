import { router, type Href } from 'expo-router';

import type { StudentParams } from '@/features/students/student';

/** "2학년 3반" → 그 반 학생 사진, 아니면 학년 고르기 */
function classroomHref(classroom?: string): Href {
  const m = classroom?.match(/^(\d+)학년 (\d+)반$/);
  return m ? { pathname: '/find/[grade]/[classNo]', params: { grade: m[1], classNo: m[2] } } : '/find';
}

/**
 * 기록하러 가기.
 * - 학생이 정해져 있으면 10초 관찰 기록으로
 * - 반이 정해져 있으면 그 반 학생 사진으로
 * - 아니면 학생 찾기(학년·반 선택)로
 *
 * 예전에는 "기록" 탭 화면이 포커스될 때 넘겼는데, 탭이 이미 선택된 상태로 남으면 포커스가 다시 오지 않아
 * 빈 화면에 멈췄다. 그래서 부르는 쪽에서 바로 넘긴다.
 */
export function openRecord(target: { student?: StudentParams; classroom?: string } = {}) {
  if (target.student) router.push({ pathname: '/observation/[studentId]', params: target.student });
  else router.push(classroomHref(target.classroom));
}
