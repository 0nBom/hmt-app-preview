/**
 * 소집 검토 요청 (학교 관리자). 같은 학생을 여러 교사가 같은 항목으로 반복 관찰하면
 * 서버가 검토 신호를 만들고 학교 관리자에게 푸시를 보낸다. 실제 회의는 관리자가 따로 소집한다.
 *
 * 기준: hmt-backend hmt/api/routers/convocations.py, meetings.py
 * - GET  /api/me/meeting-review-signals?before            → { signals[], next_cursor }
 * - GET  /api/me/meeting-review-signals/unread-count      → { unread_count }
 * - POST /api/me/meeting-review-signals/{id}/ack          → { id, acknowledged_at }
 * - POST /api/meetings/from-detection  { source: "OBSERVATION_SIGNAL", id: signal_id } (Idempotency-Key) → 회의
 * - GET  /api/meeting-participant-candidates?after        → { candidates: [{ user_id }], next_cursor }
 * - GET  /api/school-admin/accounts?after&limit           → { accounts: [{ user_id, login_id, name }], next_after }
 * - PUT  /api/meetings/{meeting_id}/convocation (Idempotency-Key)
 *        { version: 0, review_signal_id, starts_at, ends_at, location, participant_ids }
 *
 * 푸시 data 는 일반 소집과 같은 { type: "meeting_convocation" } 이라 앱은 둘을 구분하지 못한다.
 * 그래서 회의 목록 화면 위쪽에 검토 요청을 함께 보여준다.
 * 관리자가 아니면 목록 조회가 403 FORBIDDEN 이다. 그때는 검토 요청 칸을 숨긴다.
 */
import { ApiError, apiGet, apiPost, apiPut, isApiConfigured } from '@/lib/api/client';
import { newRequestId } from '@/features/observation/api';

import { addDemoConvocation } from './api';

export type ReviewSignal = {
  /** 내 수신 행 ID. 수신 확인에 쓴다 */
  id: string;
  signal_id: string;
  student_id: string;
  enrollment_id: string;
  item_code: string;
  threshold: number;
  window_days: number;
  min_authors: number;
  record_count: number;
  author_count: number;
  state: 'OPEN' | 'CONVOKED';
  meeting_id: string | null;
  created_at: string;
  acknowledged_at: string | null;
};

type ReviewPage = { signals: ReviewSignal[]; next_cursor: string | null };

/** 관리자가 아니면 null */
export async function fetchReviewSignals(): Promise<ReviewSignal[] | null> {
  if (!isApiConfigured) return DEMO_SIGNALS.map((s) => ({ ...s }));
  try {
    return (await apiGet<ReviewPage>('/api/me/meeting-review-signals')).signals;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'FORBIDDEN') return null;
    throw e;
  }
}

/** 단건 조회 API 가 없어 최근 50건에서 찾는다 */
export async function fetchReviewSignal(id: string): Promise<ReviewSignal> {
  const list = await fetchReviewSignals();
  if (list == null) throw new ApiError('FORBIDDEN', 403);
  const found = list.find((s) => s.id === id);
  if (!found) throw new ApiError('NOT_FOUND', 404);
  return found;
}

export async function acknowledgeReviewSignal(id: string): Promise<{ id: string; acknowledged_at: string }> {
  if (!isApiConfigured) {
    const s = DEMO_SIGNALS.find((x) => x.id === id);
    if (!s) throw new ApiError('NOT_FOUND', 404);
    s.acknowledged_at ??= new Date().toISOString();
    return { id, acknowledged_at: s.acknowledged_at };
  }
  return apiPost(`/api/me/meeting-review-signals/${encodeURIComponent(id)}/ack`);
}

// ---- 회의 소집 ----

export type Participant = { user_id: string; name: string };

/** 회의 자료를 읽을 수 있는 같은 학교 교직원. 이름은 관리자용 계정 목록에서 붙인다 */
export async function fetchParticipants(): Promise<Participant[]> {
  if (!isApiConfigured) return DEMO_PARTICIPANTS;
  const ids: string[] = [];
  let after: string | null = null;
  for (let i = 0; i < 20; i++) {
    const q: string = after ? `?after=${encodeURIComponent(after)}` : '';
    const page: { candidates: { user_id: string }[]; next_cursor: string | null } = await apiGet(
      `/api/meeting-participant-candidates${q}`,
    );
    ids.push(...page.candidates.map((c) => c.user_id));
    after = page.next_cursor;
    if (!after) break;
  }

  const names = new Map<string, string>();
  try {
    let cursor: string | null = null;
    for (let i = 0; i < 20; i++) {
      const q = new URLSearchParams({ limit: '100' });
      if (cursor) q.set('after', cursor);
      const page: { accounts: { user_id: string; login_id: string; name: string | null }[]; next_after: string | null } =
        await apiGet(`/api/school-admin/accounts?${q}`);
      for (const a of page.accounts) names.set(a.user_id, a.name?.trim() || a.login_id);
      cursor = page.next_after;
      if (!cursor) break;
    }
  } catch {
    // 이름을 못 받아도 소집은 할 수 있게 둔다
  }
  return ids
    .map((id) => ({ user_id: id, name: names.get(id) ?? '이름 없는 계정' }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}

export type ConveneInput = {
  starts_at: string;
  ends_at: string;
  location: string;
  participant_ids: string[];
};

// 같은 검토 요청으로 회의를 두 번 만들지 않도록 화면을 다시 열어도 같은 키·회의를 쓴다
const createKeys = new Map<string, string>();
const createdMeetings = new Map<string, string>();
const conveneKeys = new Map<string, string>();

/**
 * 검토 요청으로 회의를 만들고(이미 만들었으면 그 회의) 일정·참석자를 저장해 소집 알림을 보낸다.
 * 반환값은 회의 ID.
 */
export async function conveneFromSignal(signal: ReviewSignal, input: ConveneInput): Promise<string> {
  if (!isApiConfigured) return demoConvene(signal, input);

  let meetingId = signal.meeting_id ?? createdMeetings.get(signal.signal_id);
  if (!meetingId) {
    let key = createKeys.get(signal.signal_id);
    if (!key) createKeys.set(signal.signal_id, (key = newRequestId()));
    const meeting = await apiPost<{ id: string }>(
      '/api/meetings/from-detection',
      { source: 'OBSERVATION_SIGNAL', id: signal.signal_id },
      { headers: { 'Idempotency-Key': key } },
    );
    meetingId = meeting.id;
    createdMeetings.set(signal.signal_id, meetingId);
  }

  const body = { version: 0, review_signal_id: signal.signal_id, ...input };
  // 같은 내용 재시도면 같은 키(서버가 재발송하지 않음), 내용이 바뀌면 새 키
  const fingerprint = `${meetingId}:${JSON.stringify(body)}`;
  let key = conveneKeys.get(fingerprint);
  if (!key) conveneKeys.set(fingerprint, (key = newRequestId()));
  await apiPut(`/api/meetings/${encodeURIComponent(meetingId)}/convocation`, body, {
    headers: { 'Idempotency-Key': key },
  });
  return meetingId;
}

const MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  FORBIDDEN: '학교 관리자만 소집 검토 요청을 처리할 수 있어요.',
  NOT_FOUND: '검토 요청을 찾을 수 없어요. 학생 재학 정보가 바뀌었을 수 있어요.',
  STATE_CONFLICT: '다른 관리자가 이미 이 건으로 회의를 소집했어요. 회의 목록에서 확인해주세요.',
  RECORD_CHANGED: '그 사이 이 회의 일정이 먼저 저장됐어요. 회의 목록에서 확인해주세요.',
  MEETING_START_IN_PAST: '시작 시각이 이미 지났어요. 다른 시각을 골라주세요.',
  INVALID_MEETING_PARTICIPANT: '회의 자료를 볼 수 없는 참석자가 있어요. 참석자를 다시 골라주세요.',
  IDEMPOTENCY_CONFLICT: '같은 요청이 다른 내용으로 처리됐어요. 화면을 닫고 다시 시도해주세요.',
  INVALID_REQUEST: '입력한 내용을 다시 확인해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요.',
  TIMEOUT: '응답이 늦어요. 잠시 뒤 다시 시도해주세요.',
};

export function reviewErrorMessage(e: unknown, fallback: string) {
  return MESSAGES[e instanceof ApiError ? e.code : ''] ?? fallback;
}

// ---- 시연 모드 ----

const hoursAgo = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

const DEMO_SIGNALS: ReviewSignal[] = [
  {
    id: 'demo-review-1',
    signal_id: 'demo-signal-1',
    student_id: 'demo-student-1',
    enrollment_id: 'demo-enrollment-1',
    item_code: 'E01',
    threshold: 3,
    window_days: 14,
    min_authors: 2,
    record_count: 4,
    author_count: 3,
    state: 'OPEN',
    meeting_id: null,
    created_at: hoursAgo(2),
    acknowledged_at: null,
  },
];

const DEMO_PARTICIPANTS: Participant[] = [
  { user_id: 'demo-user-1', name: '김교감' },
  { user_id: 'demo-user-2', name: '이상담' },
  { user_id: 'demo-user-3', name: '박담임' },
];

function demoConvene(signal: ReviewSignal, input: ConveneInput): Promise<string> {
  const s = DEMO_SIGNALS.find((x) => x.signal_id === signal.signal_id);
  if (s?.state === 'CONVOKED') return Promise.reject(new ApiError('STATE_CONFLICT', 409));
  const meetingId = `demo-meeting-review-${signal.signal_id}`;
  if (s) Object.assign(s, { state: 'CONVOKED', meeting_id: meetingId });
  const now = new Date().toISOString();
  addDemoConvocation({
    id: meetingId,
    student_id: signal.student_id,
    title: '학생 지원 검토 회의',
    agenda: '여러 선생님이 반복해서 관찰한 내용을 함께 검토합니다.',
    scheduled_at: input.starts_at,
    location: input.location,
    duty_codes: [],
    participant_ids: input.participant_ids,
    state: 'SCHEDULED',
    crisis_alert_id: null,
    created_at: now,
    updated_at: now,
  });
  return Promise.resolve(meetingId);
}
