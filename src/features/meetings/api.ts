/**
 * 회의 소집 (참석자 쪽). 백엔드에 요청한 계약 (아직 서버 미구현):
 * - GET /api/me/meeting-convocations?limit&before  → { convocations: Convocation[], next_cursor }
 * - GET /api/me/meeting-convocations/{id}          → Convocation
 * 소집은 학교 관리자(교감·담당교사)가 하고, 참석자는 직무로 정한다.
 * 응답 필드는 앱 쪽 제안이다. 서버 계약이 확정되면 맞춘다.
 */
import type { DutyCode } from '@/constants/duties';
import { ApiError, apiGet } from '@/lib/api/client';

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
  participant_ids?: string[];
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
  const q = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) q.set('before', before);
  return apiGet<ConvocationPage>(`/api/me/meeting-convocations?${q}`);
}

export function fetchConvocation(id: string): Promise<Convocation> {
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
