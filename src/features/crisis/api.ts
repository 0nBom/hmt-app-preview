/**
 * 위기 신호(C) API. 기준: hmt-backend `codex/teacher-pages-api` 브랜치
 * - GET  /api/students/{student_id}/crisis-codes
 * - POST /api/me/crisis-alerts               (기록자: 알리기)
 * - GET  /api/me/crisis-alerts/{alert_id}    (기록자: 본인이 보낸 알림 상태)
 * - GET  /api/me/crisis-alerts               (수신자: 받은 알림함. 본인 작성 목록이 아님)
 * - POST /api/me/crisis-alerts/{alert_id}/ack (수신자: 확인)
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

/** 받은 위기 알림 (수신함 한 건) */
export type ReceivedAlert = {
  id: string;
  student_id: string;
  crisis_code: CrisisCode;
  content: string;
  created_at: string;
  acknowledged_at: string | null;
};

export type ReceivedAlertPage = { alerts: ReceivedAlert[]; next_cursor: string | null };

/** 코드 → 이름. 수신함 응답에는 코드만 오므로 화면 표시에 쓴다. */
export const CRISIS_LABELS = Object.fromEntries(DEMO_CODES.map((c) => [c.code, c.label])) as Record<
  CrisisCode,
  string
>;

/** C03~C05: 아동학대 의심. 교직원은 신고의무자다. */
export const isAbuseSuspected = (code: CrisisCode) => code === 'C03' || code === 'C04' || code === 'C05';

export function fetchCrisisCodes(studentId: string): Promise<{ codes: CrisisCodeItem[] }> {
  if (!isApiConfigured) return Promise.resolve({ codes: DEMO_CODES });
  return apiGet(`/api/students/${encodeURIComponent(studentId)}/crisis-codes`);
}

/** demo: 시연 모드에서만 쓰는 학생 이름 (서버 모드에서는 무시) */
export function createCrisisAlert(
  input: CrisisAlertInput,
  demo?: { studentName: string },
): Promise<CrisisAlertCreated> {
  if (!isApiConfigured) return Promise.resolve(demoCreate(input, demo?.studentName));
  return apiPost<CrisisAlertCreated>('/api/me/crisis-alerts', input);
}

export function fetchCrisisAlert(id: string): Promise<CrisisAlertStatus> {
  if (!isApiConfigured) return Promise.resolve(demoStatus(id));
  return apiGet<CrisisAlertStatus>(`/api/me/crisis-alerts/${encodeURIComponent(id)}`);
}

const PAGE_SIZE = 50;

/** 받은 위기 알림함. 최신순, before 는 이전 페이지의 next_cursor */
export function fetchReceivedAlerts(before?: string): Promise<ReceivedAlertPage> {
  if (!isApiConfigured) return Promise.resolve(demoInbox());
  const q = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) q.set('before', before);
  return apiGet<ReceivedAlertPage>(`/api/me/crisis-alerts?${q}`);
}

/**
 * 받은 알림 한 건. 수신자용 상세 API가 아직 없어 수신함을 넘기며 찾는다.
 * (푸시 알림으로 들어올 때 alert_id 만 있으므로 필요)
 */
export async function fetchReceivedAlert(id: string): Promise<ReceivedAlert> {
  let before: string | undefined;
  for (let page = 0; page < 5; page++) {
    const res = await fetchReceivedAlerts(before);
    const found = res.alerts.find((a) => a.id === id);
    if (found) return found;
    if (!res.next_cursor) break;
    before = res.next_cursor;
  }
  throw new ApiError('NOT_FOUND', 404);
}

/** 수신 확인. 이미 확인했으면 처음 확인한 시각을 그대로 돌려준다. */
export function acknowledgeCrisisAlert(id: string): Promise<{ id: string; acknowledged_at: string }> {
  if (!isApiConfigured) return Promise.resolve(demoAck(id));
  return apiPost(`/api/me/crisis-alerts/${encodeURIComponent(id)}/ack`, {});
}

/** 학생 이름. 수신함 응답에는 student_id 만 있어서 따로 조회한다. 실패하면 null */
export async function fetchStudentName(studentId: string): Promise<string | null> {
  if (!isApiConfigured) return demoStudentNames.get(studentId) ?? null;
  try {
    const s = await apiGet<{ display_name: string }>(`/api/students/${encodeURIComponent(studentId)}`);
    return s.display_name;
  } catch {
    return null;
  }
}

// ---- 시연 모드 ----
// 시연에서는 내가 보낸 알림을 내가 받은 것처럼 수신함에도 넣어 흐름 전체를 볼 수 있게 한다.

type DemoAlert = CrisisAlertInput & { created_at: string; acknowledged_at: string | null };

const demoAlerts = new Map<string, DemoAlert>();
const demoStudentNames = new Map<string, string>([
  ['demo-student-1', '정○○'],
  ['demo-student-2', '한○○'],
]);

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

/** 처음부터 수신함에 있는 시연 알림 */
const DEMO_INBOX: ReceivedAlert[] = [
  {
    id: 'demo-received-2',
    student_id: 'demo-student-1',
    crisis_code: 'C03',
    content: 'C03 신체 학대 의심',
    created_at: minutesAgo(12),
    acknowledged_at: null,
  },
  {
    id: 'demo-received-1',
    student_id: 'demo-student-2',
    crisis_code: 'C07',
    content: 'C07 가출·연락 두절',
    created_at: minutesAgo(60 * 26),
    acknowledged_at: minutesAgo(60 * 25),
  },
];

function demoInbox(): ReceivedAlertPage {
  const mine: ReceivedAlert[] = [...demoAlerts].reverse().map(([id, a]) => ({
    id,
    student_id: a.student_id,
    crisis_code: a.crisis_code,
    content: a.content,
    created_at: a.created_at,
    acknowledged_at: a.acknowledged_at,
  }));
  return { alerts: [...mine, ...DEMO_INBOX], next_cursor: null };
}

function demoAck(id: string) {
  const at = new Date().toISOString();
  const mine = demoAlerts.get(id);
  if (mine) {
    mine.acknowledged_at ??= at;
    return { id, acknowledged_at: mine.acknowledged_at };
  }
  const seeded = DEMO_INBOX.find((a) => a.id === id);
  if (!seeded) throw new ApiError('NOT_FOUND', 404);
  seeded.acknowledged_at ??= at;
  return { id, acknowledged_at: seeded.acknowledged_at };
}

function demoCreate(input: CrisisAlertInput, studentName?: string): CrisisAlertCreated {
  const id = `demo-alert-${demoAlerts.size + 1}`;
  demoAlerts.set(id, { ...input, created_at: new Date().toISOString(), acknowledged_at: null });
  if (studentName) demoStudentNames.set(input.student_id, studentName);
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
    // 시연: 수신함에서 확인하면 첫 번째 수신자가 확인한 것으로 보여준다
    recipients: DEFAULT_RECIPIENTS[alert.crisis_code].map((label, i) => ({
      duties: [{ code: label, label }],
      duty_status: 'current',
      acknowledgement: i === 0 && alert.acknowledged_at ? 'ACKNOWLEDGED' : 'PENDING',
      acknowledged_at: i === 0 ? alert.acknowledged_at : null,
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
