/**
 * 위기 신호(C) API. 기준: hmt-backend `codex/teacher-pages-api` 브랜치
 * - GET  /api/students/{student_id}/crisis-codes
 * - POST /api/me/crisis-alerts
 * - GET  /api/me/crisis-alerts/{alert_id}
 */
import { ApiError, apiGet, apiPost, isApiConfigured } from '@/lib/api/client';

export type CrisisCode = 'C01' | 'C02' | 'C03' | 'C04' | 'C05' | 'C06' | 'C07';

export type CrisisCodeItem = { code: CrisisCode; label: string; description: string };

/**
 * 기본 알림 대상 (디자인 5 표기). 실제 수신자는 학교 관리자의 라우팅 설정에 따라 서버가 정한다.
 * 백엔드 기본 템플릿: C01·C02 전문상담교사·교감 / C03~C05 교감·담당교사 / C06 학교폭력담당 / C07 담임·교감
 */
export const DEFAULT_RECIPIENTS: Record<CrisisCode, string[]> = {
  C01: ['전문상담교사', '교감'],
  C02: ['전문상담교사', '교감'],
  C03: ['교감', '아동학대 담당'],
  C04: ['교감', '아동학대 담당'],
  C05: ['교감', '아동학대 담당'],
  C06: ['학교폭력 담당'],
  C07: ['담임', '교감'],
};

const DEMO_CODES: CrisisCodeItem[] = [
  { code: 'C01', label: '자해 흔적·암시', description: '상처, 자해 암시 글·그림' },
  { code: 'C02', label: '자살 관련 언급', description: '죽고 싶다는 말, 작별 암시' },
  { code: 'C03', label: '신체 학대 의심', description: '설명 안 되는 멍, 귀가 두려움' },
  { code: 'C04', label: '방임 의심', description: '식사·위생·치료 방치 정황' },
  { code: 'C05', label: '성 관련 피해 의심', description: '피해 진술, 맞지 않는 언행' },
  { code: 'C06', label: '학교폭력 피해 진술', description: '본인·목격 학생의 진술' },
  { code: 'C07', label: '가출·연락 두절', description: '연락 안 되는 결석, 가출 언급' },
];

export type CrisisAlertInput = {
  request_id: string;
  student_id: string;
  crisis_code: CrisisCode;
  /** 서버 필수 (1~2000자) */
  content: string;
};

export type CrisisAlertCreated = {
  id: string;
  state: 'CREATED';
  recipient_count: number;
  routing_warning: 'NO_RECIPIENTS' | null;
};

export type CrisisRecipient = {
  duties: { code: string; label: string }[];
  duty_status: 'current' | 'unavailable';
  acknowledgement: 'PENDING' | 'ACKNOWLEDGED';
  acknowledged_at: string | null;
  sms_state: string;
  sms_due_at: string;
};

export type CrisisAlertStatus = {
  id: string;
  state: 'CREATED';
  created_at: string;
  routing_warning: 'NO_RECIPIENTS' | null;
  initial_notification: { status: string };
  recipients: CrisisRecipient[];
  guidance: string[];
  emergency_contacts: { emergency: string[]; suicide_prevention: string };
  counselor_phone: { status: string; number: string | null };
  reminder: { kind: string; after_minutes: number; escalation: string };
};

export function fetchCrisisCodes(studentId: string): Promise<{ codes: CrisisCodeItem[] }> {
  if (!isApiConfigured) return Promise.resolve({ codes: DEMO_CODES });
  return apiGet(`/api/students/${encodeURIComponent(studentId)}/crisis-codes`);
}

export function createCrisisAlert(input: CrisisAlertInput): Promise<CrisisAlertCreated> {
  if (!isApiConfigured) return Promise.resolve(demoCreate(input));
  return apiPost<CrisisAlertCreated>('/api/me/crisis-alerts', input);
}

export function fetchCrisisAlert(id: string): Promise<CrisisAlertStatus> {
  if (!isApiConfigured) return Promise.resolve(demoStatus(id));
  return apiGet<CrisisAlertStatus>(`/api/me/crisis-alerts/${encodeURIComponent(id)}`);
}

// ---- 시연 모드 ----

const demoAlerts = new Map<string, CrisisAlertInput & { created_at: string }>();

function demoCreate(input: CrisisAlertInput): CrisisAlertCreated {
  const id = `demo-alert-${demoAlerts.size + 1}`;
  demoAlerts.set(id, { ...input, created_at: new Date().toISOString() });
  return {
    id,
    state: 'CREATED',
    recipient_count: DEFAULT_RECIPIENTS[input.crisis_code].length,
    routing_warning: null,
  };
}

function demoStatus(id: string): CrisisAlertStatus {
  const alert = demoAlerts.get(id);
  if (!alert) throw new ApiError('NOT_FOUND', 404);
  const due = new Date(Date.parse(alert.created_at) + 10 * 60 * 1000).toISOString();
  return {
    id,
    state: 'CREATED',
    created_at: alert.created_at,
    routing_warning: null,
    initial_notification: { status: 'not_integrated' },
    recipients: DEFAULT_RECIPIENTS[alert.crisis_code].map((label) => ({
      duties: [{ code: label, label }],
      duty_status: 'current',
      acknowledgement: 'PENDING',
      acknowledged_at: null,
      sms_state: 'SCHEDULED',
      sms_due_at: due,
    })),
    guidance: [
      '학생을 혼자 두지 마세요. 담당자가 올 때까지 곁에 있어 주세요.',
      '비난하거나 설득하지 말고 이야기를 들어주세요.',
      '전문상담교사에게 직접 전화로도 알려주세요.',
    ],
    emergency_contacts: { emergency: ['119', '112'], suicide_prevention: '109' },
    counselor_phone: { status: 'not_integrated', number: null },
    reminder: { kind: 'unacknowledged_sms', after_minutes: 10, escalation: 'not_implemented' },
  };
}

const MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  FORBIDDEN: '계정 승인 전이라 위기 신호를 보낼 수 없어요. 전문상담교사나 교감에게 직접 알려주세요.',
  NOT_FOUND: '학생이나 알림을 찾을 수 없어요.',
  IDEMPOTENCY_CONFLICT: '이미 보낸 알림과 내용이 달라요. 다시 눌러주세요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 다시 눌러주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 전문상담교사나 교감에게 직접 알려주세요.',
  TIMEOUT: '응답이 늦어요. 다시 누르거나 담당자에게 직접 알려주세요.',
};

export function crisisErrorMessage(e: unknown, fallback = '알리지 못했어요. 담당자에게 직접 알려주세요.') {
  const code = e instanceof ApiError ? e.code : '';
  return MESSAGES[code] ?? fallback;
}
