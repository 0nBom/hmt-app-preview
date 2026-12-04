/**
 * 회의 소집 (참석자 쪽). 기준: hmt-backend hmt/application/convocations.py app_convocations
 * - GET /api/me/meeting-convocations?limit&before  → { convocations: Convocation[], next_cursor }
 * - GET /api/me/meeting-convocations/{id}          → Convocation (id 는 회의 ID 와 같다)
 * 서버는 일정 오름차순(오래된 회의부터)이고, 이름과 달리 before 커서는 "그보다 나중 일정"을 준다.
 * 그래서 첫 페이지만 보면 옛 소집에 가려 다가오는 회의가 안 보일 수 있다 → fetchConvocationsFrom 으로 이어 받는다.
 */
import type { DutyCode } from '@/constants/duties';
import { ApiError, apiGet, isApiConfigured } from '@/lib/api/client';

export type ConvocationState = 'SCHEDULED' | 'CANCELLED';

export type Convocation = {
  id: string;
  student_id: string;
  title: string;
  agenda: string;
  /** ISO 시각 */
  scheduled_at: string;
  location: string;
  /** 참석 직무. 지금 서버는 교직원 ID 로 소집하므로 항상 빈 배열이다 */
  duty_codes: DutyCode[];
  /** 실제 소집 대상 교직원 ID. 이 목록은 내가 들어 있는 소집만 주므로 나도 포함된다 */
  participant_ids: string[];
  state: ConvocationState;
  /** 위기 알림에서 소집한 경우 */
  crisis_alert_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ConvocationPage = { convocations: Convocation[]; next_cursor: string | null };

/** 서버 상한 */
const PAGE_SIZE = 100;
/** 한 번에 이어 받는 최대 페이지 수. 넘으면 next_cursor 로 이어 받는다 */
const MAX_PAGES = 10;

/** 내가 참석 대상인 소집 한 페이지. 일정 오름차순 */
export function fetchMyConvocations(before?: string): Promise<ConvocationPage> {
  if (!isApiConfigured) return Promise.resolve({ convocations: DEMO, next_cursor: null });
  const q = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) q.set('before', before);
  return apiGet<ConvocationPage>(`/api/me/meeting-convocations?${q}`);
}

/**
 * cursor 부터 끝까지(최대 MAX_PAGES 페이지) 이어 받는다.
 * 다가오는 회의는 뒤쪽 페이지에 있으므로 홈·목록은 이것을 쓴다. 다 못 받았으면 next_cursor 가 남는다.
 */
export async function fetchConvocationsFrom(cursor?: string): Promise<ConvocationPage> {
  const convocations: Convocation[] = [];
  let next: string | null = cursor ?? null;
  for (let i = 0; i < MAX_PAGES; i++) {
    const page = await fetchMyConvocations(next ?? undefined);
    convocations.push(...page.convocations);
    next = page.next_cursor;
    if (!next) break;
  }
  return { convocations, next_cursor: next };
}

/** 다가오는 회의는 가까운 순, 지난·취소된 회의는 최근 순 */
export function splitConvocations(items: Convocation[], now = Date.now()) {
  const at = (c: Convocation) => Date.parse(c.scheduled_at);
  const upcoming = items.filter((c) => isUpcoming(c, now)).sort((a, b) => at(a) - at(b));
  const rest = items.filter((c) => !isUpcoming(c, now)).sort((a, b) => at(b) - at(a));
  return { upcoming, rest };
}

export function fetchConvocation(id: string): Promise<Convocation> {
  if (!isApiConfigured) {
    const found = DEMO.find((c) => c.id === id);
    return found ? Promise.resolve(found) : Promise.reject(new ApiError('NOT_FOUND', 404));
  }
  return apiGet<Convocation>(`/api/me/meeting-convocations/${encodeURIComponent(id)}`);
}

/** 지난 회의·취소된 회의는 "다가오는 회의"로 세지 않는다 */
export const isUpcoming = (c: Convocation, now = Date.now()) =>
  c.state === 'SCHEDULED' && Date.parse(c.scheduled_at) >= now;

const MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  FORBIDDEN: '이 회의를 볼 수 있는 직무가 아니에요.',
  NOT_FOUND: '회의를 찾을 수 없어요. 취소됐거나 참석 대상이 바뀌었을 수 있어요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요.',
  TIMEOUT: '응답이 늦어요. 잠시 뒤 다시 시도해주세요.',
};

export function meetingErrorMessage(e: unknown, fallback: string) {
  return MESSAGES[e instanceof ApiError ? e.code : ''] ?? fallback;
}

// ---- 시연 모드 ----

const at = (daysFromNow: number, hour: number, minute = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

/** 시연 모드에서 검토 요청으로 소집한 회의를 목록에 넣는다 */
export function addDemoConvocation(c: Convocation) {
  if (!DEMO.some((x) => x.id === c.id)) DEMO.unshift(c);
}

const DEMO: Convocation[] = [
  {
    id: 'demo-meeting-1',
    student_id: 'demo-student-1',
    title: '학생맞춤통합지원 회의',
    agenda: '신체 학대 의심 신고 후 보호 조치와 상담 연계를 논의합니다.',
    scheduled_at: at(1, 15, 30),
    location: '교무실 옆 소회의실',
    duty_codes: [],
    participant_ids: ['demo-me', 'demo-user-1', 'demo-user-2', 'demo-user-3'],
    state: 'SCHEDULED',
    crisis_alert_id: 'demo-received-2',
    created_at: at(0, 9),
    updated_at: at(0, 9),
  },
  {
    id: 'demo-meeting-2',
    student_id: 'demo-student-2',
    title: '연락 두절 학생 사례 회의',
    agenda: '결석이 이어지는 학생의 소재 확인 결과를 공유합니다.',
    scheduled_at: at(3, 14),
    location: '상담실',
    duty_codes: [],
    participant_ids: ['demo-me', 'demo-user-1', 'demo-user-3'],
    state: 'CANCELLED',
    crisis_alert_id: null,
    created_at: at(-1, 10),
    updated_at: at(0, 8),
  },
];
