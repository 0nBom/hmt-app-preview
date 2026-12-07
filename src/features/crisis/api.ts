/**
 * 위기 신호(C) API. 기준: 학맞통 클라우드.openapi.json
 * - POST /api/me/crisis-alerts                  알림 만들기 → { id, state, recipient_count, routing_warning }
 * - GET  /api/me/crisis-alerts                  내가 받은 알림 목록 (수신자 화면용). 무효 커서는 422
 * - GET  /api/me/crisis-alerts/unread-count     확인하지 않은 받은 알림 수
 * - POST /api/me/crisis-alerts/{alert_id}/ack   받은 알림 확인
 * - GET/PUT/DELETE /api/me/crisis-contact       위기 알림 연락처
 *
 * 위기 항목 목록·알림 단건 상태 API 는 없다. 항목(C01~C07)은 서버 enum 과 같은 고정 목록을 쓰고,
 * 보낸 뒤 화면은 만들기 응답(수신자 수·라우팅 경고)으로 그린다.
 */
import { ApiError, apiDelete, apiGet, apiPost, apiPut, isApiConfigured, onSessionReset } from '@/lib/api/client';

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

export const CRISIS_CODES: CrisisCodeItem[] = [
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
  recipient_count?: number;
  routing_warning?: 'NO_RECIPIENTS' | null;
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
  /** 서버가 정한 수신자 수. 수신자별 상태(recipients)를 모를 때 쓴다. */
  recipient_count: number | null;
  routing_warning: 'NO_RECIPIENTS' | null;
  initial_notification: { status: string };
  recipients: CrisisRecipient[];
  guidance: string[];
  emergency_contacts: { emergency: string[]; suicide_prevention: string };
  counselor_phone: { status: string; number: string | null };
  reminder: { kind: string; after_minutes: number; escalation: string };
};

export type ReceivedCrisisAlert = {
  id: string;
  student_id: string;
  crisis_code: CrisisCode;
  content: string;
  created_at: string;
  /** PRIMARY: 처음 받은 알림 / SECONDARY: 아무도 10분 안에 확인하지 않아 학교 관리자에게 넘어온 알림 */
  delivery_stage: 'PRIMARY' | 'SECONDARY';
  acknowledged_at: string | null;
};

export type CrisisContactStatus = { registered: boolean; consent_version?: string; consented_at?: string };

/** 서버가 받는 개인정보 동의 버전 (PUT /api/me/crisis-contact 의 consent_version const) */
export const CRISIS_CONTACT_CONSENT_VERSION = '2026-11-03';

/** 위기 항목. 서버 enum(C01~C07)과 같은 고정 목록이다. */
export function fetchCrisisCodes(): Promise<{ codes: CrisisCodeItem[] }> {
  return Promise.resolve({ codes: CRISIS_CODES });
}

/** 보낸 알림. 단건 조회 API 가 없어 이 앱에서 보낸 알림의 응답을 기억해 둔다. */
const sent = new Map<string, CrisisAlertInput & { created_at: string; created: CrisisAlertCreated }>();
onSessionReset(() => sent.clear());

export async function createCrisisAlert(input: CrisisAlertInput): Promise<CrisisAlertCreated> {
  const created = isApiConfigured
    ? await apiPost<CrisisAlertCreated>('/api/me/crisis-alerts', input)
    : demoCreate(input);
  sent.set(created.id, { ...input, created_at: new Date().toISOString(), created });
  return created;
}

export async function fetchCrisisAlert(id: string): Promise<CrisisAlertStatus> {
  const alert = sent.get(id);
  if (!alert) throw new ApiError('NOT_FOUND', 404);
  return isApiConfigured ? sentStatus(id, alert) : demoStatus(id);
}

/** GET /api/me/crisis-alerts — 내가 수신자로 지정된 알림 */
export function fetchReceivedCrisisAlerts(before?: string): Promise<{
  alerts: ReceivedCrisisAlert[];
  next_cursor: string | null;
}> {
  if (!isApiConfigured) return Promise.resolve({ alerts: [], next_cursor: null });
  const q = new URLSearchParams({ limit: '50' });
  if (before) q.set('before', before);
  return apiGet(`/api/me/crisis-alerts?${q}`);
}

/** GET /api/me/crisis-alerts/unread-count — 현재 수신 권한이 있는 미확인 알림 수 */
export function fetchUnreadCrisisCount(): Promise<{ unread_count: number }> {
  return apiGet('/api/me/crisis-alerts/unread-count');
}

export function acknowledgeCrisisAlert(id: string): Promise<{ id: string; acknowledged_at: string }> {
  return apiPost(`/api/me/crisis-alerts/${encodeURIComponent(id)}/ack`);
}

export function fetchCrisisContact(): Promise<CrisisContactStatus> {
  if (!isApiConfigured) return Promise.resolve({ registered: false });
  return apiGet('/api/me/crisis-contact');
}

/** PUT /api/me/crisis-contact — 승인된 위기 알림 직무 담당자만 저장할 수 있다(그 전에는 FORBIDDEN). */
export function saveCrisisContact(phone: string, extension: string | null): Promise<CrisisContactStatus> {
  if (!isApiConfigured) return Promise.resolve({ registered: true, consent_version: CRISIS_CONTACT_CONSENT_VERSION });
  return apiPut('/api/me/crisis-contact', {
    phone,
    extension: extension || null,
    consent: true,
    consent_version: CRISIS_CONTACT_CONSENT_VERSION,
  });
}

export function deleteCrisisContact(): Promise<{ state: 'DELETED' }> {
  if (!isApiConfigured) return Promise.resolve({ state: 'DELETED' });
  return apiDelete('/api/me/crisis-contact');
}

const CONTACT_MESSAGES: Record<string, string> = {
  FORBIDDEN: '위기 알림 직무가 승인된 담당자만 연락처를 등록할 수 있어요.',
  CONTACT_ENCRYPTION_NOT_CONFIGURED: '서버 설정이 끝나지 않아 연락처를 등록할 수 없어요. 학교 관리자에게 알려주세요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 연락처를 관리할 수 있어요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 연락처를 관리할 수 있어요.',
  INVALID_REQUEST: '번호를 확인해주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

/** 위기 알림 연락처 조회·저장·삭제 오류 문구 */
export function crisisContactErrorMessage(e: unknown, fallback: string): string {
  return (e instanceof ApiError && CONTACT_MESSAGES[e.code]) || fallback;
}

/** 서버 응답만으로 만든 보낸 뒤 상태. 수신자별 확인 여부·문자 일정은 알 수 없다. */
function sentStatus(id: string, alert: CrisisAlertInput & { created_at: string; created: CrisisAlertCreated }): CrisisAlertStatus {
  return {
    ...BASE_STATUS,
    id,
    created_at: alert.created_at,
    recipient_count: alert.created.recipient_count ?? null,
    routing_warning: alert.created.routing_warning ?? null,
    recipients: [],
  };
}

const BASE_STATUS: Omit<CrisisAlertStatus, 'id' | 'created_at' | 'recipient_count' | 'routing_warning' | 'recipients'> = {
  state: 'CREATED',
  initial_notification: { status: 'not_integrated' },
  guidance: [
    '학생을 혼자 두지 마세요. 담당자가 올 때까지 곁에 있어 주세요.',
    '비난하거나 설득하지 말고 이야기를 들어주세요.',
    '전문상담교사에게 직접 전화로도 알려주세요.',
  ],
  emergency_contacts: { emergency: ['119', '112'], suicide_prevention: '109' },
  counselor_phone: { status: 'not_integrated', number: null },
  reminder: { kind: 'unacknowledged_sms', after_minutes: 10, escalation: 'not_implemented' },
};

// ---- 시연 모드 ----

let demoSeq = 0;

function demoCreate(input: CrisisAlertInput): CrisisAlertCreated {
  const id = `demo-alert-${++demoSeq}`;
  return {
    id,
    state: 'CREATED',
    recipient_count: DEFAULT_RECIPIENTS[input.crisis_code].length,
    routing_warning: null,
  };
}

function demoStatus(id: string): CrisisAlertStatus {
  const alert = sent.get(id)!;
  const due = new Date(Date.parse(alert.created_at) + 10 * 60 * 1000).toISOString();
  return {
    ...BASE_STATUS,
    id,
    created_at: alert.created_at,
    recipient_count: DEFAULT_RECIPIENTS[alert.crisis_code].length,
    routing_warning: null,
    recipients: DEFAULT_RECIPIENTS[alert.crisis_code].map((label) => ({
      duties: [{ code: label, label }],
      duty_status: 'current',
      acknowledgement: 'PENDING',
      acknowledged_at: null,
      sms_state: 'SCHEDULED',
      sms_due_at: due,
    })),
  };
}

const MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  PRIMARY_AUTH_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  MFA_REQUIRED: '패스키 인증이 필요해요. 다시 로그인해주세요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 보낼 수 있어요. 전문상담교사나 교감에게 직접 알려주세요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 보낼 수 있어요. 전문상담교사나 교감에게 직접 알려주세요.',
  FORBIDDEN: '계정 승인 전이라 위기 신호를 보낼 수 없어요. 전문상담교사나 교감에게 직접 알려주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 전문상담교사나 교감에게 직접 알려주세요.',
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
