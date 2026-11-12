import { ApiError, apiGet, apiPost, isApiConfigured } from '@/lib/api/client';
import {
  DEMO_CATALOG,
  type Category,
  type Intensity,
  type Location,
  type ObservationCatalog,
} from './catalog';
import { demoCreate, demoEdit, demoGet, demoList } from './demoStore';

/** 코드형 내용 (코드표가 있는 학교급) */
export type CodedObservationData = {
  observation_codes: string[];
  strength_codes?: string[];
  intensity?: Intensity;
  location?: Location;
  memo?: string;
};

/** 분류·본문 내용 (코드표가 아직 없는 학교급) */
export type TextObservationData = {
  category: Category;
  content: string;
};

export type ObservationData = CodedObservationData | TextObservationData;

export type ObservationInput = ObservationData & { request_id: string; student_id: string };
export type ObservationEdit = ObservationData & { version: number };

export type Selection = { code: string; category: Category; label: string };

/**
 * 지원 상태. 백엔드는 아직 연동 전이라 항상 null 을 준다(support_status_integration: not_integrated).
 * 값 이름은 연동되면 서버 기준으로 맞춘다.
 */
export type SupportStatus = 'IN_SUPPORT' | 'CLOSED' | null;

export type ObservationRecord = {
  id: string;
  student_id: string;
  student: { id: string; reference: string; display_name: string } | null;
  category: Category | null;
  content: string | null;
  created_at: string;
  version: number;
  editable_until: string;
  can_edit: boolean;
  format: 'coded' | 'legacy';
  observations: Selection[];
  strengths: Selection[];
  intensity: Intensity | null;
  location: Location | null;
  memo: string | null;
  support_status: SupportStatus;
};

export type ObservationPage = {
  observations: ObservationRecord[];
  next_cursor: string | null;
  has_more: boolean;
};

/** GET /api/students/{student_id}/observation-catalog — 학교급에 맞는 코드표 */
export function fetchObservationCatalog(studentId: string): Promise<ObservationCatalog> {
  if (!isApiConfigured) return Promise.resolve(DEMO_CATALOG);
  return apiGet<ObservationCatalog>(
    `/api/students/${encodeURIComponent(studentId)}/observation-catalog`,
  );
}

/**
 * POST /api/observations
 * 같은 request_id로 같은 내용을 다시 보내면 서버가 같은 기록을 돌려준다(재시도 안전).
 * `studentInfo`는 시연 모드에서 목록에 보일 학생 표시용이다.
 */
export function createObservation(
  input: ObservationInput,
  studentInfo: { name: string; reference: string },
): Promise<ObservationRecord> {
  if (!isApiConfigured) return Promise.resolve(demoCreate(input, studentInfo));
  return apiPost<ObservationRecord>('/api/observations', input);
}

/** POST /api/observations/{id} — 최초 저장 후 5분 안에만 고칠 수 있다. */
export function editObservation(id: string, input: ObservationEdit): Promise<ObservationRecord> {
  if (!isApiConfigured) return Promise.resolve(demoEdit(id, input));
  return apiPost<ObservationRecord>(`/api/observations/${encodeURIComponent(id)}`, input);
}

/** GET /api/observations/{id} */
export function fetchObservation(id: string): Promise<ObservationRecord> {
  if (!isApiConfigured) return Promise.resolve(demoGet(id));
  return apiGet<ObservationRecord>(`/api/observations/${encodeURIComponent(id)}`);
}

/** GET /api/observations — 내 기록, 기본 최근 30일 */
export function fetchMyObservations(before?: string): Promise<ObservationPage> {
  if (!isApiConfigured) return Promise.resolve(demoList());
  const q = new URLSearchParams({ limit: '30' });
  if (before) q.set('before', before);
  return apiGet<ObservationPage>(`/api/observations?${q}`);
}

/** request_id 용 UUID v4. 중복 요청 구분용이라 보안 난수가 아니어도 된다. */
export function newRequestId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

const MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  MFA_REQUIRED: '추가 인증이 필요해요. 다시 로그인해주세요.',
  FORBIDDEN: '계정 승인 전이라 관찰 기록을 남길 수 없어요.',
  NOT_FOUND: '기록이나 학생을 찾을 수 없어요.',
  OBSERVATION_CATALOG_UNAVAILABLE: '이 학교급은 항목 코드표가 아직 준비되지 않았어요.',
  INVALID_OBSERVATION_CODE: '선택할 수 없는 항목이 있어요. 화면을 새로고침해주세요.',
  INVALID_OBSERVATION_FORMAT: '기록 형식은 바꿀 수 없어요.',
  IDEMPOTENCY_CONFLICT: '이미 저장된 기록과 내용이 달라요. 다시 저장해주세요.',
  EDIT_WINDOW_CLOSED: '저장하고 5분이 지나 더 고칠 수 없어요.',
  RECORD_CHANGED: '다른 곳에서 먼저 고쳤어요. 내 기록에서 다시 열어주세요.',
  INVALID_REQUEST: '입력한 내용을 확인해주세요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 잠시 후 다시 시도해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

export function apiErrorCode(e: unknown): string {
  return e instanceof ApiError ? e.code : '';
}

export function observationErrorMessage(
  e: unknown,
  fallback = '저장하지 못했어요. 잠시 후 다시 시도해주세요.',
): string {
  return MESSAGES[apiErrorCode(e)] ?? fallback;
}
