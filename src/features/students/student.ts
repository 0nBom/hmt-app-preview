import { useLocalSearchParams } from 'expo-router';

/**
 * 화면 사이에 넘기는 최소 학생 정보.
 * 학생 찾기(학년·반·검색) 화면에서 받은 값을 라우트 파라미터로 그대로 넘긴다.
 * 학생 상세 API(GET /api/students/{id})는 지원 메모를 함께 주므로 기록 화면에서는 쓰지 않는다.
 */
export type StudentRef = {
  id: string;
  name: string;
  grade?: number;
  classNo?: number;
  number?: number;
  /** 체육복 색 (#RRGGBB). 미설정이면 없음 */
  uniform?: string;
  /** 서버 학생 참조(학번 등). 학년·반을 모를 때 표시용 */
  reference?: string;
};

export type StudentParams = {
  studentId: string;
  name: string;
  grade?: string;
  classNo?: string;
  number?: string;
  uniform?: string;
};

export function toStudentParams(s: StudentRef): StudentParams {
  const p: StudentParams = { studentId: s.id, name: s.name };
  if (s.grade != null) p.grade = String(s.grade);
  if (s.classNo != null) p.classNo = String(s.classNo);
  if (s.number != null) p.number = String(s.number);
  if (s.uniform) p.uniform = s.uniform;
  return p;
}

const num = (v?: string) => (v && /^\d+$/.test(v) ? Number(v) : undefined);

export function useStudentParams(): StudentRef & { params: StudentParams } {
  const raw = useLocalSearchParams<StudentParams>();
  const ref: StudentRef = {
    id: raw.studentId,
    name: raw.name || '학생',
    grade: num(raw.grade),
    classNo: num(raw.classNo),
    number: num(raw.number),
    uniform: raw.uniform && /^#[0-9a-fA-F]{6}$/.test(raw.uniform) ? raw.uniform : undefined,
  };
  // 다른 화면으로 넘길 때는 학생 정보만 넘긴다 (edit 같은 화면 전용 파라미터 제외)
  return { ...ref, params: toStudentParams(ref) };
}

/** "2학년 3반 12번" */
export function studentLongLabel(s: StudentRef): string {
  const parts = [
    s.grade != null && `${s.grade}학년`,
    s.classNo != null && `${s.classNo}반`,
    s.number != null && `${s.number}번`,
  ].filter(Boolean);
  return parts.join(' ');
}

/** "2-3-12" */
export function studentShortLabel(s: StudentRef): string {
  return [s.grade, s.classNo, s.number].filter((v) => v != null).join('-');
}
