/**
 * 회의 소집 (참석자 쪽). 백엔드에 요청한 계약 (아직 서버 미구현):
 * - GET /api/me/meeting-convocations?limit&before  → { convocations: Convocation[], next_cursor }
 * - GET /api/me/meeting-convocations/{id}          → Convocation
 * 소집은 학교 관리자(교감·담당교사)가 하고, 참석자는 직무로 정한다.
 * 응답 필드는 앱 쪽 제안이다. 서버 계약이 확정되면 맞춘다.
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
  /** 참석 직무 */
  duty_codes: DutyCode[];
  state: ConvocationState;
  /** 위기 알림에서 소집한 경우 */
  crisis_alert_id: string | null;
  created_at: string;
  updated_at: string;
};

export type ConvocationPage = { convocations: Convocation[]; next_cursor: string | null };

const PAGE_SIZE = 50;

/** 내가 참석 대상인 소집. 일시 가까운 순 */
export function fetchMyConvocations(before?: string): Promise<ConvocationPage> {
  if (!isApiConfigured) return Promise.resolve({ convocations: DEMO, next_cursor: null });
  const q = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) q.set('before', before);
  return apiGet<ConvocationPage>(`/api/me/meeting-convocations?${q}`);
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

const DEMO: Convocation[] = [
  {
    id: 'demo-meeting-1',
    student_id: 'demo-student-1',
    title: '학생맞춤통합지원 회의',
    agenda: '신체 학대 의심 신고 후 보호 조치와 상담 연계를 논의합니다.',
    scheduled_at: at(1, 15, 30),
    location: '교무실 옆 소회의실',
    duty_codes: ['PRINCIPAL', 'COUNSELOR', 'HOMEROOM'],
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
    duty_codes: ['PRINCIPAL', 'HOMEROOM'],
    state: 'CANCELLED',
    crisis_alert_id: null,
    created_at: at(-1, 10),
    updated_at: at(0, 8),
  },
];
