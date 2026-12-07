import { apiGet, isApiConfigured, isDevSession, onSessionReset } from '@/lib/api/client';
import type { ClassRoom, ClassRoster, Grade, Student } from './types';

/**
 * 학생 목록. 기준: dev 서버 openapi.json
 *   GET /api/students?scope=observation
 *     → [{ id, reference, display_name, grade, class_no, student_no, photo_id }]
 *   scope=observation 은 관찰 입력용 교내 명단(학년·반·번호가 있는 학생 전체),
 *   기본값(records)은 기록 열람 권한이 있는 학생만 준다. 학생 찾기는 관찰 입력이 목적이라 observation 을 쓴다.
 *   GET /api/students/{id}/photos/{photo_id} → 사진(PNG/JPEG). 기록 열람 권한이 있는 학생만 photo_id 가 온다.
 *   GET /api/school/grade-settings → { grades: [{ grade, uniform_color }] } 학교 관리자가 정한 학년별 체육복 색
 *
 * EXPO_PUBLIC_API_URL 이 없으면 시연용 데이터를 쓴다.
 */
export type DirectoryStudent = {
  id: string;
  reference: string;
  display_name: string;
  grade?: number | null;
  class_no?: number | null;
  student_no?: number | null;
  photo_id?: string | null;
  /**
   * 명세에 없는 개발용 필드(hmt-local-backend 가짜 세션): 명렬표의 실제 반·번호.
   * 이때 reference 는 "학교-학년도-20312" 형식이라 학번으로 풀 수 없어서 이 값을 먼저 쓴다.
   */
  classroom?: number;
  number?: number;
};

/** 학생 사진을 보여줄 수 있는지. 사진은 서버가 학교에서 올린 것만 주고, 없으면 기본 그림을 보여준다. */
export const STUDENT_PHOTOS_AVAILABLE = isApiConfigured;

const CACHE_MS = 60_000;
let cache: { at: number; promise: Promise<DirectoryStudent[]> } | null = null;
let gradeCache: Promise<Map<number, string | null>> | null = null;
// 학생 목록과 학교 설정은 계정마다 다르다. 계정이 바뀌면 다시 받는다.
onSessionReset(() => {
  cache = null;
  gradeCache = null;
});

export function fetchStudentDirectory(): Promise<DirectoryStudent[]> {
  if (!isApiConfigured) return Promise.resolve([]);
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    // 개발용 로컬 서버는 scope 를 모른다
    const promise = apiGet<DirectoryStudent[]>(isDevSession ? '/api/students' : '/api/students?scope=observation');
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

/** 서버가 준 학년·반·번호를 먼저 쓰고, 없으면 학번을 풀어 본다. */
function placementOf(s: DirectoryStudent) {
  const classNo = s.class_no ?? s.classroom;
  const number = s.student_no ?? s.number;
  if (s.grade && classNo && number) return { grade: s.grade, classNo, number };
  return parseStudentReference(s.reference);
}

/** 학생 사진 경로. 사진이 없으면 null. 개발용 로컬 서버는 학생마다 하나인 /photo 경로를 쓴다. */
export function photoPathOf(s: DirectoryStudent): string | null {
  const id = encodeURIComponent(s.id);
  if (s.photo_id) return `/api/students/${id}/photos/${encodeURIComponent(s.photo_id)}`;
  return isDevSession ? `/api/students/${id}/photo` : null;
}

/** 학생 id 로 사진 경로를 찾는다. 학생 목록(1분 캐시)에서 찾으므로 화면마다 따로 부르지 않는다. */
export async function findStudentPhotoPath(id: string): Promise<string | null> {
  const s = (await fetchStudentDirectory()).find((d) => d.id === id);
  return s ? photoPathOf(s) : null;
}

async function directoryByClass() {
  const list = await fetchStudentDirectory();
  return list.flatMap((s) => {
    const p = placementOf(s);
    return p ? [{ ...p, id: s.id, name: s.display_name, photoPath: photoPathOf(s) }] : [];
  });
}

/**
 * 학년별 체육복 색 (학교 관리자가 웹에서 정한다). 학년 수도 학교 설정을 따른다.
 * 학교 역할이 없는 계정은 403 이라 그때는 빈 설정으로 보고 앱 기본 색을 쓴다.
 */
function fetchGradeSettings(): Promise<Map<number, string | null>> {
  if (!gradeCache) {
    const promise = apiGet<{ grades: { grade: number; uniform_color: string | null }[] }>(
      '/api/school/grade-settings',
    ).then(
      (r) => new Map(r.grades.map((g) => [g.grade, g.uniform_color])),
      () => new Map<number, string | null>(),
    );
    gradeCache = promise;
  }
  return gradeCache;
}

function gradeOf(grade: number, uniform?: string | null): Grade {
  const base = DEFAULT_GRADE_COLORS.find((c) => c.grade === grade) ?? fallbackGrade(grade);
  if (!uniform || !/^#[0-9a-fA-F]{6}$/.test(uniform)) return base;
  // 학교가 정한 색은 이름을 모르므로 이름 없이 색만 쓴다
  return { ...base, colorName: '', color: uniform.toUpperCase(), onColor: isLight(uniform) ? 'dark' : 'light' };
}

/** 밝은 배경이면 글자를 어둡게 */
function isLight(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.6;
}

export async function fetchGrades(): Promise<Grade[]> {
  if (!isApiConfigured) return MOCK_GRADES;
  const [settings, students] = await Promise.all([fetchGradeSettings(), directoryByClass()]);
  const grades = new Set([...settings.keys(), ...students.map((s) => s.grade)]);
  return [...grades].sort((a, b) => a - b).map((g) => gradeOf(g, settings.get(g)));
}

export async function fetchClasses(grade: number): Promise<ClassRoom[]> {
  if (!isApiConfigured) {
    return Array.from({ length: 6 }, (_, i) => ({ grade, classNo: i + 1, department: '[학과명]' }));
  }
  const classes = new Set((await directoryByClass()).filter((s) => s.grade === grade).map((s) => s.classNo));
  return [...classes].sort((a, b) => a - b).map((classNo) => ({ grade, classNo, department: '' }));
}

export async function fetchClassRoster(grade: number, classNo: number): Promise<ClassRoster> {
  if (!isApiConfigured) return mockRoster(grade, classNo);
  const [settings, all] = await Promise.all([fetchGradeSettings(), directoryByClass()]);
  const students: Student[] = all
    .filter((s) => s.grade === grade && s.classNo === classNo)
    .sort((a, b) => a.number - b.number)
    .map((s) => ({ id: s.id, number: s.number, name: s.name, photoPath: s.photoPath }));
  return { grade, classNo, department: '', gradeColor: gradeOf(grade, settings.get(grade)).color, students };
}

/** 학년 체육복 색. 검색 결과처럼 학년만 아는 곳에서 쓴다. */
export async function fetchGradeColor(grade: number): Promise<string> {
  if (!isApiConfigured) return gradeOf(grade).color;
  return gradeOf(grade, (await fetchGradeSettings()).get(grade)).color;
}

export type StudentHit = { id: string; name: string; grade: number; classNo: number; number: number };

/**
 * 이름 또는 학번으로 학생 찾기. 서버 학생 목록(GET /api/students) 안에서 찾는다.
 * - 숫자만 넣으면 학번 앞자리로 찾는다 ("203" → 2학년 3반, "20312" → 2학년 3반 12번)
 * - 그 밖에는 이름에 들어 있는 글자로 찾는다
 * 기록 저장에 학년·반·번호가 필요해서 학년·반·번호를 모르는 학생은 결과에 넣지 않는다.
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

/** 학교가 체육복 색을 정하지 않았을 때 쓰는 기본 색 */
const DEFAULT_GRADE_COLORS: Grade[] = [
  { grade: 1, admissionYear: 2026, colorName: '파랑', color: '#2A73B8', onColor: 'light' },
  { grade: 2, admissionYear: 2025, colorName: '초록', color: '#167A65', onColor: 'light' },
  { grade: 3, admissionYear: 2024, colorName: '연두', color: '#CFE77A', onColor: 'dark' },
];

function fallbackGrade(grade: number): Grade {
  return { grade, admissionYear: new Date().getFullYear() - grade + 1, colorName: '', color: '#167A65', onColor: 'light' };
}

// ---- 시연용 데이터 ----

const MOCK_GRADES = DEFAULT_GRADE_COLORS;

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
      photoPath: null,
    })),
  };
}
