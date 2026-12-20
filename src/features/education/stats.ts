/**
 * 교육청 관리자 관찰 통계. 기준: hmt-backend hmt/api/observation_stats.py, routers/education_admin.py
 * - GET /api/education-admin/schools                  관할 학교 { schools: [{ school_id, name }] }.
 *                                                      교육청 관리자가 아니면 403 — 로그인 뒤 갈 화면을 고르는 데도 쓴다.
 * - GET /api/education-admin/observations/stats       ?school_id=(반복, 생략하면 관할 전체)&from&to&bucket
 *   from·to 는 한국 시간 날짜(YYYY-MM-DD), to 는 포함하지 않는다. 기간은 1~366일.
 * 학생 이름·기록 내용은 없고 건수만 온다.
 */
import { ApiError, apiGet } from '@/lib/api/client';

export type ManagedSchool = { school_id: string; name: string };

/** GET /api/education-admin/schools */
export async function fetchManagedSchools(): Promise<ManagedSchool[]> {
  const r = await apiGet<{ schools: ManagedSchool[] }>('/api/education-admin/schools');
  return r.schools ?? [];
}

/**
 * 교육청 관리자 계정인지. 관할 학교 목록을 읽을 수 있으면 교육청 관리자다(웹도 같은 방법으로 고른다).
 * 403·404 면 아니다. 그 밖의 오류(네트워크 등)는 던진다.
 */
export async function isEducationAdmin(): Promise<boolean> {
  try {
    await fetchManagedSchools();
    return true;
  } catch (e) {
    if (e instanceof ApiError && (e.status === 403 || e.status === 404)) return false;
    throw e;
  }
}

export type Bucket = 'week' | 'month';

export type StatsCounts = { record_count: number; student_count: number };

export type ObservationStats = {
  period: { from: string; to: string; bucket: Bucket };
  totals: StatsCounts;
  series: (StatsCounts & { start: string })[];
  domains: { code: string; record_count: number; items: { code: string; record_count: number }[] }[];
  strengths: { code: string; record_count: number }[];
  groups: (StatsCounts & { school_id: string | null; school_name: string | null })[];
};

export type Period = '4w' | '3m' | 'year';

export const PERIODS: { code: Period; label: string }[] = [
  { code: '4w', label: '최근 4주' },
  { code: '3m', label: '최근 3개월' },
  { code: 'year', label: '이번 학년도' },
];

const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * 기간 → from·to(제외)·bucket. 휴대폰 시간대가 한국이라고 보고 날짜를 만든다.
 * 이번 학년도는 3월 1일부터 오늘까지다(1·2월이면 지난해 3월부터).
 */
export function periodRange(period: Period, now = new Date()): { from: string; to: string; bucket: Bucket } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);
  if (period === '4w') {
    return { from: ymd(new Date(to.getFullYear(), to.getMonth(), to.getDate() - 28)), to: ymd(to), bucket: 'week' };
  }
  if (period === '3m') {
    return { from: ymd(new Date(today.getFullYear(), today.getMonth() - 2, 1)), to: ymd(to), bucket: 'month' };
  }
  const year = today.getMonth() >= 2 ? today.getFullYear() : today.getFullYear() - 1;
  return { from: ymd(new Date(year, 2, 1)), to: ymd(to), bucket: 'month' };
}

/** GET /api/education-admin/observations/stats. schoolId 가 null 이면 관할 학교 전체 */
export function fetchEducationStats(schoolId: string | null, period: Period): Promise<ObservationStats> {
  const range = periodRange(period);
  const q = new URLSearchParams({ from: range.from, to: range.to, bucket: range.bucket });
  if (schoolId) q.append('school_id', schoolId);
  return apiGet<ObservationStats>(`/api/education-admin/observations/stats?${q}`);
}

const MESSAGES: Record<string, string> = {
  FORBIDDEN: '교육청 관리자 계정만 볼 수 있어요.',
  NOT_FOUND: '관할 학교가 아니에요. 학교를 다시 골라주세요.',
  INVALID_REQUEST: '기간을 다시 골라주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.',
};

export function educationStatsErrorMessage(e: unknown): string {
  return (e instanceof ApiError && MESSAGES[e.code]) || '통계를 불러오지 못했어요. 잠시 후 다시 시도해주세요.';
}
