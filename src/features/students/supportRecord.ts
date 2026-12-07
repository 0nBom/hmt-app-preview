/**
 * 학생 지원 기록. 기준: 학맞통 클라우드.openapi.json
 * - GET  /api/students/{student_id}  → { id, reference, display_name, support_note, version }
 * - POST /api/students/{student_id}  { support_note(전체, 4000자 이하), version(마지막으로 받은 값) }
 *
 * 담당으로 배정된 교사만 보고 고칠 수 있다(서버 DB RLS). 배정이 없으면 404 NOT_FOUND 로 온다.
 * 다른 사람이 먼저 고쳤으면 version 이 달라 409 RECORD_CHANGED 가 온다.
 */
import { ApiError, apiGet, apiPost, isApiConfigured } from '@/lib/api/client';

export const SUPPORT_NOTE_MAX = 4000;

export type SupportRecord = {
  id: string;
  reference: string;
  display_name: string;
  support_note: string;
  version: number;
};

const path = (id: string) => `/api/students/${encodeURIComponent(id)}`;

export function fetchSupportRecord(studentId: string, demoName = ''): Promise<SupportRecord> {
  if (!isApiConfigured) return Promise.resolve(demoGet(studentId, demoName));
  return apiGet<SupportRecord>(path(studentId));
}

export function saveSupportRecord(studentId: string, supportNote: string, version: number): Promise<SupportRecord> {
  if (!isApiConfigured) return demoSave(studentId, supportNote, version);
  return apiPost<SupportRecord>(path(studentId), { support_note: supportNote, version });
}

const MESSAGES: Record<string, string> = {
  NOT_FOUND: '담당으로 배정된 학생만 지원 기록을 볼 수 있어요.',
  RECORD_CHANGED: '다른 선생님이 먼저 고쳤어요. 지금 저장된 내용을 확인하고 다시 저장해주세요.',
  STATE_CONFLICT: '지금은 이 학생의 기록을 고칠 수 없어요. 잠시 후 다시 시도해주세요.',
  INVALID_REQUEST: `지원 기록은 ${SUPPORT_NOTE_MAX.toLocaleString()}자까지 쓸 수 있어요.`,
  BODY_TOO_LARGE: `지원 기록은 ${SUPPORT_NOTE_MAX.toLocaleString()}자까지 쓸 수 있어요.`,
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 학생 정보를 볼 수 있어요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 학생 정보를 볼 수 있어요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 다시 시도해주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_UNAVAILABLE: '서버를 쓸 수 없어요. 잠시 후 다시 시도해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

export function supportRecordErrorMessage(e: unknown, fallback: string): string {
  return (e instanceof ApiError && MESSAGES[e.code]) || fallback;
}

// ---- 시연 모드 (앱을 끄면 사라진다) ----

const demo = new Map<string, SupportRecord>();

function demoGet(id: string, name: string): SupportRecord {
  let r = demo.get(id);
  if (!r) {
    r = { id, reference: '', display_name: name, support_note: '', version: 0 };
    demo.set(id, r);
  }
  return { ...r };
}

async function demoSave(id: string, note: string, version: number): Promise<SupportRecord> {
  const cur = demoGet(id, '');
  if (cur.version !== version) throw new ApiError('RECORD_CHANGED', 409);
  if (note.length > SUPPORT_NOTE_MAX) throw new ApiError('INVALID_REQUEST', 422);
  const next = { ...cur, support_note: note, version: version + 1 };
  demo.set(id, next);
  return { ...next };
}
