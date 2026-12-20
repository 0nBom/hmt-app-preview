/**
 * 담임 반 관찰 통계. 서버에 담임용 통계 API 가 없어 앱에서 센다.
 *
 * 1. 반 명단: GET /api/students?scope=observation (학생 찾기와 같은 1분 캐시)
 * 2. 학생마다: GET /api/students/{id}/observations?limit=100&offset — 이번 학년도 기록, 최신순
 *    그 반 담임이면 누가 썼든 그 학생의 기록을 모두 준다(작성자 정보는 빼고). 그래서 다른 선생님이
 *    쓴 기록도 통계에 들어간다. 요청마다 서버 감사 기록(observation.read)에 학생별 열람이 남는다.
 * 3. 받은 기록을 기간별로 센다 (summarize). 이름·학생 목록은 담임 화면에서만 쓰고 어디에도 저장하지 않는다.
 */
import { fetchObservationCatalog } from '@/features/observation/api';
import { AREAS, FALLBACK_CATALOG, STRENGTH, type AreaCode, type Intensity } from '@/features/observation/catalog';
import { fetchClassRoster } from '@/features/students/api';
import type { Student } from '@/features/students/types';
import { ApiError, apiGet } from '@/lib/api/client';

/** 통계에 쓰는 기록 필드. 메모는 받지만 쓰지 않는다. */
export type ClassRecord = {
  id: string;
  studentId: string;
  createdAt: Date;
  itemCodes: string[];
  strengthCodes: string[];
  intensity: Intensity | null;
};

export type ClassData = {
  grade: number;
  classNo: number;
  gradeColor: string;
  students: Student[];
  records: ClassRecord[];
  /** 권한이 없거나(404) 불러오지 못한 학생. 통계에서 빠진다 */
  missing: Student[];
  /** 코드 → 이름 */
  labels: Record<string, string>;
  loadedAt: Date;
};

type RecordRaw = {
  id: string;
  student_id: string;
  item_codes: string[];
  strength_codes: string[];
  intensity: string | null;
  created_at: string;
};

/** 서버 한도(le=100) */
const PAGE = 100;
/** 한 학생에서 받을 최대 쪽 수. 이번 학년도 기록만 오므로 보통 1쪽이다 */
const MAX_PAGES = 10;
/** 한꺼번에 보내는 학생 요청 수 */
const CONCURRENCY = 4;

async function studentRecords(studentId: string): Promise<ClassRecord[]> {
  const out: ClassRecord[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({ limit: String(PAGE), offset: String(page * PAGE) });
    const res = await apiGet<{ rows: RecordRaw[]; has_more: boolean }>(
      `/api/students/${encodeURIComponent(studentId)}/observations?${q}`,
    );
    for (const r of res.rows) {
      out.push({
        id: r.id,
        studentId,
        createdAt: new Date(r.created_at),
        itemCodes: r.item_codes ?? [],
        strengthCodes: r.strength_codes ?? [],
        intensity: r.intensity === 'LOW' || r.intensity === 'MEDIUM' || r.intensity === 'HIGH' ? r.intensity : null,
      });
    }
    if (!res.has_more) break;
  }
  return out;
}

/** 순서를 지키며 limit 개씩 동시에 돌린다 */
async function mapLimited<T, R>(items: T[], limit: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

/** 이 오류가 나면 다른 학생도 똑같이 실패하므로 바로 멈춘다 */
const FATAL = new Set([
  'AUTHENTICATION_REQUIRED',
  'CAMPUS_NETWORK_REQUIRED',
  'APP_DEVICE_REQUIRED',
  'MFA_REQUIRED',
  'FRESH_MFA_REQUIRED',
  'NETWORK_ERROR',
]);

export async function fetchClassData(grade: number, classNo: number): Promise<ClassData> {
  const [roster, catalog] = await Promise.all([
    fetchClassRoster(grade, classNo),
    fetchObservationCatalog().catch(() => FALLBACK_CATALOG),
  ]);
  const results = await mapLimited(roster.students, CONCURRENCY, async (s) => {
    try {
      return { student: s, records: await studentRecords(s.id) };
    } catch (e) {
      if (e instanceof ApiError && FATAL.has(e.code)) throw e;
      return { student: s, records: null };
    }
  });
  const missing = results.filter((r) => r.records == null).map((r) => r.student);
  // 반 전체를 하나도 못 읽었으면 권한 문제다. 빈 통계 대신 오류로 알린다
  if (roster.students.length > 0 && missing.length === roster.students.length) {
    throw new ApiError('HOMEROOM_READ_DENIED', 403);
  }
  return {
    grade,
    classNo,
    gradeColor: roster.gradeColor,
    students: roster.students,
    records: results.flatMap((r) => r.records ?? []),
    missing,
    labels: Object.fromEntries(catalog.codes.map((c) => [c.code, c.label])),
    loadedAt: new Date(),
  };
}

// ---- 집계 ----

export type Period = '4w' | 'year';

export const PERIODS: readonly { code: Period; label: string }[] = [
  { code: '4w', label: '최근 4주' },
  { code: 'year', label: '이번 학년도' },
];

export type CountRow = { code: string; label: string; count: number };
export type TrendBar = { label: string; count: number; current: boolean };
export type StudentRow = {
  student: Student;
  count: number;
  high: number;
  last: Date | null;
  /** 가장 많이 나온 영역 이름 */
  topArea: string | null;
};

export type ClassStats = {
  records: number;
  /** 기록이 1건 이상 있는 학생 */
  observedStudents: number;
  /** 통계에 들어간 학생 (권한 없는 학생 제외) */
  countedStudents: number;
  highRecords: number;
  strengthRecords: number;
  areas: CountRow[];
  strengths: CountRow[];
  topItems: CountRow[];
  trend: TrendBar[];
  students: StudentRow[];
  unobserved: Student[];
};

const DAY = 86_400_000;

function startOfDay(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** 월요일 0시 */
function startOfWeek(d: Date) {
  const s = startOfDay(d);
  return new Date(s.getTime() - ((s.getDay() + 6) % 7) * DAY);
}

const AREA_ORDER: { code: AreaCode | 'S'; name: string }[] = [...AREAS, STRENGTH];
const areaName = (code: string) => AREA_ORDER.find((a) => a.code === code)?.name ?? code;

export function summarize(data: ClassData, period: Period, now = new Date()): ClassStats {
  // 최근 4주: 이번 주 월요일 포함 4주. 이번 학년도: 서버가 준 기록 전체
  const thisWeek = startOfWeek(now);
  const from = period === '4w' ? new Date(thisWeek.getTime() - 3 * 7 * DAY) : null;
  const records = data.records.filter((r) => !from || r.createdAt >= from);

  const missingIds = new Set(data.missing.map((s) => s.id));
  const counted = data.students.filter((s) => !missingIds.has(s.id));

  const areaCount = new Map<string, number>();
  const itemCount = new Map<string, number>();
  const strengthCount = new Map<string, number>();
  let highRecords = 0;
  let strengthRecords = 0;

  type Acc = { count: number; high: number; last: Date | null; areas: Map<string, number> };
  const byStudent = new Map<string, Acc>();

  for (const r of records) {
    // 강도는 어려움의 정도라 강점만 있는 기록은 '강'으로 세지 않는다
    const high = r.intensity === 'HIGH' && r.itemCodes.length > 0;
    if (high) highRecords++;
    if (r.strengthCodes.length) strengthRecords++;
    // 한 기록에 같은 영역 항목이 여럿이어도 영역은 한 번만 센다
    const areas = new Set(r.itemCodes.map((c) => c[0]));
    for (const a of areas) areaCount.set(a, (areaCount.get(a) ?? 0) + 1);
    for (const c of new Set(r.itemCodes)) itemCount.set(c, (itemCount.get(c) ?? 0) + 1);
    for (const c of new Set(r.strengthCodes)) strengthCount.set(c, (strengthCount.get(c) ?? 0) + 1);

    const acc = byStudent.get(r.studentId) ?? { count: 0, high: 0, last: null, areas: new Map() };
    acc.count++;
    if (high) acc.high++;
    if (!acc.last || r.createdAt > acc.last) acc.last = r.createdAt;
    for (const a of areas) acc.areas.set(a, (acc.areas.get(a) ?? 0) + 1);
    byStudent.set(r.studentId, acc);
  }

  const label = (code: string) => data.labels[code] ?? code;
  const sortRows = (rows: CountRow[]) => rows.sort((a, b) => b.count - a.count || a.code.localeCompare(b.code));

  const students: StudentRow[] = counted
    .flatMap((s) => {
      const acc = byStudent.get(s.id);
      if (!acc) return [];
      const top = [...acc.areas].sort((a, b) => b[1] - a[1] || AREA_ORDER.findIndex((x) => x.code === a[0]) - AREA_ORDER.findIndex((x) => x.code === b[0]))[0];
      return [{ student: s, count: acc.count, high: acc.high, last: acc.last, topArea: top ? areaName(top[0]) : null }];
    })
    .sort((a, b) => b.high - a.high || b.count - a.count || a.student.number - b.student.number);

  return {
    records: records.length,
    observedStudents: students.length,
    countedStudents: counted.length,
    highRecords,
    strengthRecords,
    areas: AREAS.map((a) => ({ code: a.code, label: a.name, count: areaCount.get(a.code) ?? 0 })),
    strengths: sortRows(
      [...strengthCount].map(([code, count]) => ({ code, label: label(code), count })),
    ),
    topItems: sortRows([...itemCount].map(([code, count]) => ({ code, label: label(code), count }))).slice(0, 5),
    trend: period === '4w' ? weeklyTrend(records, thisWeek) : monthlyTrend(records, now),
    students,
    unobserved: counted.filter((s) => !byStudent.has(s.id)),
  };
}

function weeklyTrend(records: ClassRecord[], thisWeek: Date): TrendBar[] {
  return [3, 2, 1, 0].map((ago) => {
    const start = new Date(thisWeek.getTime() - ago * 7 * DAY);
    const end = new Date(start.getTime() + 7 * DAY);
    return {
      label: ago === 0 ? '이번 주' : `${start.getMonth() + 1}/${start.getDate()}`,
      count: records.filter((r) => r.createdAt >= start && r.createdAt < end).length,
      current: ago === 0,
    };
  });
}

/** 첫 기록이 있는 달부터 이번 달까지 (최대 12달) */
function monthlyTrend(records: ClassRecord[], now: Date): TrendBar[] {
  const key = (d: Date) => d.getFullYear() * 12 + d.getMonth();
  const last = key(now);
  const first = Math.max(last - 11, Math.min(last, ...records.map((r) => key(r.createdAt))));
  const counts = new Map<number, number>();
  for (const r of records) counts.set(key(r.createdAt), (counts.get(key(r.createdAt)) ?? 0) + 1);
  const bars: TrendBar[] = [];
  for (let k = first; k <= last; k++) {
    bars.push({ label: `${(k % 12) + 1}월`, count: counts.get(k) ?? 0, current: k === last });
  }
  return bars;
}

const MESSAGES: Record<string, string> = {
  HOMEROOM_READ_DENIED: '반 학생의 기록을 볼 권한이 없어요. 담임 배정이 맞는지 학교 관리자에게 확인해주세요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 반 통계를 볼 수 있어요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 반 통계를 볼 수 있어요.',
  FORBIDDEN: '반 학생 목록을 볼 권한이 없어요. 학교 관리자에게 확인해주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

export function classStatsErrorMessage(e: unknown): string {
  return (e instanceof ApiError && MESSAGES[e.code]) || '반 통계를 불러오지 못했어요. 잠시 후 다시 시도해주세요.';
}
