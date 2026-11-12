import type { ClassRoom, ClassRoster, Grade } from './types';

/**
 * 학생 사진·명단은 웹 관리화면에서 등록한 것을 서버에서 받아온다.
 * EXPO_PUBLIC_API_URL 이 없으면 시연용 데이터를 쓴다.
 *
 * 서버 응답 형태(예정)
 *   GET /grades                          → Grade[]
 *   GET /grades/:grade/classes           → ClassRoom[]
 *   GET /grades/:grade/classes/:classNo  → ClassRoster  (students[].photoUrl = 등록 사진)
 */
const API_URL = process.env.EXPO_PUBLIC_API_URL;

async function get<T>(path: string): Promise<T> {
  // TODO: 기기 등록 후 받은 토큰을 Authorization 헤더에 싣기
  const res = await fetch(`${API_URL}${path}`, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`요청 실패 (${res.status})`);
  return res.json() as Promise<T>;
}

export function fetchGrades(): Promise<Grade[]> {
  if (!API_URL) return Promise.resolve(MOCK_GRADES);
  return get('/grades');
}

export function fetchClasses(grade: number): Promise<ClassRoom[]> {
  if (!API_URL) {
    return Promise.resolve(
      Array.from({ length: 6 }, (_, i) => ({ grade, classNo: i + 1, department: '[학과명]' })),
    );
  }
  return get(`/grades/${grade}/classes`);
}

export function fetchClassRoster(grade: number, classNo: number): Promise<ClassRoster> {
  if (!API_URL) return Promise.resolve(mockRoster(grade, classNo));
  return get(`/grades/${grade}/classes/${classNo}`);
}

// ---- 시연용 데이터 ----

const MOCK_GRADES: Grade[] = [
  { grade: 1, admissionYear: 2026, colorName: '파랑', color: '#2A73B8', onColor: 'light' },
  { grade: 2, admissionYear: 2025, colorName: '초록', color: '#167A65', onColor: 'light' },
  { grade: 3, admissionYear: 2024, colorName: '연두', color: '#CFE77A', onColor: 'dark' },
];

const SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤'];

function mockRoster(grade: number, classNo: number): ClassRoster {
  const gradeColor = MOCK_GRADES.find((g) => g.grade === grade)?.color ?? '#167A65';
  return {
    grade,
    classNo,
    department: '[학과명]',
    gradeColor,
    students: Array.from({ length: 24 }, (_, i) => ({
      id: `${grade}-${classNo}-${i + 1}`,
      number: i + 1,
      name: `${SURNAMES[i % SURNAMES.length]}○○`,
      photoUrl: null,
    })),
  };
}
