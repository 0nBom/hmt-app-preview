import { API_URL, apiGet, isApiConfigured, isDevSession, onSessionReset } from '@/lib/api/client';
import type { ClassRoom, ClassRoster, Grade, Student } from './types';

/**
 * 학생 목록. 기준: 학맞통 클라우드.openapi.json
 *   GET /api/students → [{ id, reference, display_name }]  (목록 권한 범위 안, ID 순 최대 50명)
 *
 * 서버에는 학년·반 명단·사진 API 가 없어서 reference(학번, 예: 20312 = 2학년 3반 12번)를 풀어
 * 학년·반·번호로 묶는다. 학번 형식이 아니면 학년·반 화면에 나오지 않는다.
 * EXPO_PUBLIC_API_URL 이 없으면 시연용 데이터를 쓴다.
 */
export type DirectoryStudent = {
  id: string;
  reference: string;
  display_name: string;
  /**
   * 명세에 없는 개발용 필드(hmt-local-backend 가짜 세션): 명렬표의 실제 학년·반·번호.
   * 이때 reference 는 "학교-학년도-20312" 형식이라 학번으로 풀 수 없어서 이 값을 먼저 쓴다.
   */
  grade?: number;
  classroom?: number;
  number?: number;
};

/**
 * 학생 사진을 줄 수 있는지. 클라우드 서버에는 사진이 없고(교외 전송 금지), 교내 로컬 서버의 사진을
 * 학적과 잇는 연결이 아직 없다. 연결되기 전까지는 사진으로 찾으라는 안내를 하지 않는다 (KAN-58).
 * 개발용 로컬 서버(isDevSession)만 사진을 준다.
 */
export const STUDENT_PHOTOS_AVAILABLE = isDevSession;

const CACHE_MS = 60_000;
let cache: { at: number; promise: Promise<DirectoryStudent[]> } | null = null;
// 학생 목록은 계정마다 볼 수 있는 범위가 다르다. 계정이 바뀌면 다시 받는다.
onSessionReset(() => {
  cache = null;
});

export function fetchStudentDirectory(): Promise<DirectoryStudent[]> {
  if (!isApiConfigured) return Promise.resolve([]);
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    const promise = apiGet<DirectoryStudent[]>('/api/students');
    cache = { at: Date.now(), promise };
    promise.catch(() => {
      if (cache?.promise === promise) cache = null;
    });
  }
  return cache.promise;
}

/** "20312" → 2학년 3반 12번. "2-3-12" 형식도 받는다. 모르면 null. */
export function parseStudentReference(ref: string | null | undefined) {
  const m = /^(\d)(\d{2})(\d{2})$/.exec(ref ?? '') ?? /^(\d+)-(\d+)-(\d+)$/.exec(ref ?? '');
  if (!m) return null;
  const [grade, classNo, number] = [Number(m[1]), Number(m[2]), Number(m[3])];
  return grade > 0 && classNo > 0 && number > 0 ? { grade, classNo, number } : null;
}

async function directoryByClass() {
  const list = await fetchStudentDirectory();
  return list.flatMap((s) => {
    const p =
      s.grade && s.classroom && s.number
        ? { grade: s.grade, classNo: s.classroom, number: s.number }
        : parseStudentReference(s.reference);
    return p ? [{ ...p, id: s.id, name: s.display_name }] : [];
  });
}

/**
 * 임시: 서버 학생 목록이 최대 50명(ID 순)이라 학생이 많으면 반이 빠진다.
 * 백엔드에 페이지 넘김·학년/반 필터가 생기기 전까지 1~3학년, 학년마다 1~3반은 항상 보여준다.
 */
const ALWAYS_SHOWN = 3;
const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

export async function fetchGrades(): Promise<Grade[]> {
  if (!isApiConfigured) return MOCK_GRADES;
  const grades = new Set([...upTo(ALWAYS_SHOWN), ...(await directoryByClass()).map((s) => s.grade)]);
  return [...grades].sort((a, b) => a - b).map((g) => GRADE_COLORS.find((c) => c.grade === g) ?? fallbackGrade(g));
}

export async function fetchClasses(grade: number): Promise<ClassRoom[]> {
  if (!isApiConfigured) {
    return Array.from({ length: 6 }, (_, i) => ({ grade, classNo: i + 1, department: '[학과명]' }));
  }
  const classes = new Set([
    ...upTo(ALWAYS_SHOWN),
    ...(await directoryByClass()).filter((s) => s.grade === grade).map((s) => s.classNo),
  ]);
  return [...classes].sort((a, b) => a - b).map((classNo) => ({ grade, classNo, department: '' }));
}

export async function fetchClassRoster(grade: number, classNo: number): Promise<ClassRoster> {
  if (!isApiConfigured) return mockRoster(grade, classNo);
  const students: Student[] = (await directoryByClass())
    .filter((s) => s.grade === grade && s.classNo === classNo)
    .sort((a, b) => a.number - b.number)
    .map((s) => ({ id: s.id, number: s.number, name: s.name, photoUrl: devPhotoUrl(s.id) }));
  const gradeColor = (GRADE_COLORS.find((g) => g.grade === grade) ?? fallbackGrade(grade)).color;
  return { grade, classNo, department: '', gradeColor, students };
}

export type StudentHit = { id: string; name: string; grade: number; classNo: number; number: number };

/**
 * 이름 또는 학번으로 학생 찾기. 서버 학생 목록(GET /api/students) 안에서 찾는다.
 * - 숫자만 넣으면 학번 앞자리로 찾는다 ("203" → 2학년 3반, "20312" → 2학년 3반 12번)
 * - 그 밖에는 이름에 들어 있는 글자로 찾는다
 * 기록 저장에 학년·반·번호가 필요해서 학번을 풀 수 없는 학생은 결과에 넣지 않는다.
 * 동명이인을 구분할 수 있게 학년·반·번호 순으로 돌려준다.
 */
export async function searchStudents(query: string): Promise<StudentHit[]> {
  const q = query.replace(/\s+/g, '');
  if (!q) return [];
  const all: StudentHit[] = isApiConfigured
    ? await directoryByClass()
    : MOCK_GRADES.flatMap((g) =>
        Array.from({ length: 6 }, (_, c) =>
          mockRoster(g.grade, c + 1).students.map((st) => ({
            id: st.id,
            name: st.name,
            grade: g.grade,
            classNo: c + 1,
            number: st.number,
          })),
        ).flat(),
      );
  const byNumber = /^\d+$/.test(q);
  const pad = (n: number) => String(n).padStart(2, '0');
  return all
    .filter((st) =>
      byNumber ? `${st.grade}${pad(st.classNo)}${pad(st.number)}`.startsWith(q) : st.name.replace(/\s+/g, '').includes(q),
    )
    .sort((a, b) => a.grade - b.grade || a.classNo - b.classNo || a.number - b.number);
}

/**
 * 개발용 로컬 서버에만 있는 학생 사진 (GET /api/students/{id}/photo, 세션 쿠키로 범위 확인).
 * 클라우드 명세에는 사진 API 가 없어 그때는 null.
 */
function devPhotoUrl(id: string) {
  return isDevSession ? `${API_URL}/api/students/${encodeURIComponent(id)}/photo` : null;
}

/** 학년 색. 서버에 학년 색 설정 API 가 없어 앱에 둔다. */
const GRADE_COLORS: Grade[] = [
  { grade: 1, admissionYear: 2026, colorName: '파랑', color: '#2A73B8', onColor: 'light' },
  { grade: 2, admissionYear: 2025, colorName: '초록', color: '#167A65', onColor: 'light' },
  { grade: 3, admissionYear: 2024, colorName: '연두', color: '#CFE77A', onColor: 'dark' },
];

function fallbackGrade(grade: number): Grade {
  return { grade, admissionYear: new Date().getFullYear() - grade + 1, colorName: '', color: '#167A65', onColor: 'light' };
}

// ---- 시연용 데이터 ----

const MOCK_GRADES = GRADE_COLORS;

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
