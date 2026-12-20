import { apiGet, apiGetPage, onSessionReset } from '@/lib/api/client';
import type { ClassRoom, ClassRoster, Grade, Student } from './types';

/**
 * 학생 목록. 기준: dev 서버 openapi.json
 *   GET /api/students?scope=observation
 *     → [{ id, reference, display_name, grade, class_no, student_no, photo_id }]
 *   scope=observation 은 관찰 입력용 교내 명단(학년·반·번호가 있는 학생 전체),
 *   기본값(records)은 기록 열람 권한이 있는 학생만 준다. 학생 찾기는 관찰 입력이 목적이라 observation 을 쓴다.
 *   q·limit·offset 을 주면 서버가 찾아서 쪽 단위(기본 50명, 최대 100명)로 주고, 다음 쪽이 있으면 X-Next-Offset 헤더를 붙인다.
 *   q·limit·offset 을 모두 빼면 전교생을 한 번에 준다. 큰 학교에서는 무거워서 반 명단처럼 정말 전체가 필요할 때만 쓴다.
 *   GET /api/students/{id}/photos/{photo_id} → 사진(PNG/JPEG). 기록 열람 권한이 있는 학생만 photo_id 가 온다.
 *   GET /api/school/grade-settings → { grades: [{ grade, uniform_color }] } 학교 관리자가 정한 학년별 체육복 색
 */
export type DirectoryStudent = {
  id: string;
  reference: string;
  display_name: string;
  grade?: number | null;
  class_no?: number | null;
  student_no?: number | null;
  photo_id?: string | null;
};

/** 학생 사진을 보여줄 수 있는지. 사진은 서버가 학교에서 올린 것만 주고, 없으면 기본 그림을 보여준다. */
export const STUDENT_PHOTOS_AVAILABLE = true;

const CACHE_MS = 60_000;
let cache: { at: number; promise: Promise<DirectoryStudent[]> } | null = null;
let gradeCache: Promise<Map<number, string | null>> | null = null;
// 학생 목록과 학교 설정은 계정마다 다르다. 계정이 바뀌면 다시 받는다.
onSessionReset(() => {
  cache = null;
  gradeCache = null;
});

/** 전교생 명단(1분 캐시). 반 명단·학생 id 로 이름·사진 찾기처럼 전체가 필요한 곳에서만 쓴다. 이름·학번 찾기는 searchStudents. */
export function fetchStudentDirectory(): Promise<DirectoryStudent[]> {
  if (!cache || Date.now() - cache.at > CACHE_MS) {
    const promise = apiGet<DirectoryStudent[]>('/api/students?scope=observation');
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
  if (s.grade && s.class_no && s.student_no) return { grade: s.grade, classNo: s.class_no, number: s.student_no };
  return parseStudentReference(s.reference);
}

/** 학생 사진 경로. 사진이 없으면 null. */
export function photoPathOf(s: DirectoryStudent): string | null {
  const id = encodeURIComponent(s.id);
  return s.photo_id ? `/api/students/${id}/photos/${encodeURIComponent(s.photo_id)}` : null;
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

/**
 * 학년 카드. 학교가 학년을 정해 두었으면 그 설정만으로 그려서 첫 화면에서 전교생 명단을 받지 않는다.
 * 설정이 없을 때(학교 역할이 없는 계정 등)만 명단에서 학년을 모은다.
 */
export async function fetchGrades(): Promise<Grade[]> {
  const settings = await fetchGradeSettings();
  const grades = settings.size > 0 ? new Set(settings.keys()) : new Set((await directoryByClass()).map((s) => s.grade));
  return [...grades].sort((a, b) => a - b).map((g) => gradeOf(g, settings.get(g)));
}

export async function fetchClasses(grade: number): Promise<ClassRoom[]> {
  const classes = new Set((await directoryByClass()).filter((s) => s.grade === grade).map((s) => s.classNo));
  return [...classes].sort((a, b) => a - b).map((classNo) => ({ grade, classNo, department: '' }));
}

export async function fetchClassRoster(grade: number, classNo: number): Promise<ClassRoster> {
  const [settings, all] = await Promise.all([fetchGradeSettings(), directoryByClass()]);
  const students: Student[] = all
    .filter((s) => s.grade === grade && s.classNo === classNo)
    .sort((a, b) => a.number - b.number)
    .map((s) => ({ id: s.id, number: s.number, name: s.name, photoPath: s.photoPath }));
  return { grade, classNo, department: '', gradeColor: gradeOf(grade, settings.get(grade)).color, students };
}

/** 학년 체육복 색. 검색 결과처럼 학년만 아는 곳에서 쓴다. */
export async function fetchGradeColor(grade: number): Promise<string> {
  return gradeOf(grade, (await fetchGradeSettings()).get(grade)).color;
}

export type StudentHit = { id: string; name: string; grade: number; classNo: number; number: number };

/** 한 번에 받는 검색 결과 수. 서버 기본값과 같다(최대 100). */
export const STUDENT_SEARCH_PAGE = 50;

/** 학번처럼 숫자만 넣었으면 띄어쓰기를 빼고("2 03 12" → "20312"), 이름은 앞뒤 공백만 뺀다. */
export function normalizeStudentQuery(query: string): string {
  const trimmed = query.trim();
  const digits = trimmed.replace(/\s+/g, '');
  return /^\d+$/.test(digits) ? digits : trimmed;
}

/**
 * 이름 또는 학번으로 학생 찾기 (GET /api/students?scope=observation&q&limit&offset). 서버가 권한 범위에서 찾는다.
 * - 이름은 들어 있는 글자로 찾는다 ("민수" → 김민수, 이민수)
 * - 숫자는 학번 전체("20312" → 2학년 3반 12번) 또는 번호("12")와 같은 학생을 찾는다
 * 기록 저장에 학년·반·번호가 필요해서 학년·반·번호를 모르는 학생은 결과에 넣지 않는다.
 * 서버는 id 순으로 주니, 화면에서 모은 결과를 학년·반·번호 순으로 다시 줄 세운다(sortHits).
 * nextOffset 이 있으면 그 값으로 다음 쪽을 부른다. 마지막 쪽이면 null.
 */
export async function searchStudents(
  query: string,
  offset = 0,
): Promise<{ hits: StudentHit[]; nextOffset: number | null }> {
  const q = normalizeStudentQuery(query);
  if (!q) return { hits: [], nextOffset: null };
  const params = new URLSearchParams({
    scope: 'observation',
    q,
    limit: String(STUDENT_SEARCH_PAGE),
    offset: String(offset),
  });
  const { data, nextOffset } = await apiGetPage<DirectoryStudent[]>(`/api/students?${params}`);
  const hits = data.flatMap((s) => {
    const p = placementOf(s);
    return p ? [{ ...p, id: s.id, name: s.display_name }] : [];
  });
  return { hits, nextOffset };
}

/** 동명이인을 구분할 수 있게 학년·반·번호 순으로 */
export function sortHits(hits: StudentHit[]): StudentHit[] {
  return [...hits].sort((a, b) => a.grade - b.grade || a.classNo - b.classNo || a.number - b.number);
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
