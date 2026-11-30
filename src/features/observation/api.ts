/**
 * 관찰 기록 API. 기준: 학맞통 클라우드.openapi.json
 * - GET  /api/observation-form     학교급에 맞는 코드표
 * - POST /api/observations         기록 저장 (Idempotency-Key 헤더, 학생은 학년·반·번호·이름으로 지정)
 * - GET  /api/observations         내 기록 목록 (before 커서, limit ≤ 100)
 *
 * 서버에는 기록 단건 조회·고치기 API 가 없다. 고치기는 시연 모드에서만 된다.
 */
import { fetchStudentDirectory } from '@/features/students/api';
import { ApiError, apiGet, apiPost, isApiConfigured } from '@/lib/api/client';
import {
  AREAS,
  DEFAULT_INTENSITIES,
  DEFAULT_PLACES,
  DEMO_CATALOG,
  STRENGTH,
  type AreaCode,
  type Category,
  type Intensity,
  type ObservationCatalog,
  type ObservationCode,
  type Option,
  type Place,
} from './catalog';
import { demoCreate, demoEdit, demoGet, demoList } from './demoStore';

/** 기록 대상 학생. 서버는 학생 id 가 아니라 현재 학적(학년·반·번호)과 이름으로 찾는다. */
export type ObservationStudent = { grade: number; class_no: number; student_no: number; name: string };

export type ObservationData = {
  item_codes: string[];
  strength_codes: string[];
  intensity: Intensity | null;
  place: Place | null;
  memo: string;
};

export type ObservationInput = ObservationData & { student: ObservationStudent };
/** 시연 모드 고치기용 */
export type ObservationEdit = ObservationData & { version: number };

export type Selection = { code: string; category: Category; label: string };

/**
 * 지원 상태. 서버 목록 응답에는 아직 없어 항상 null(= '전달됨')이다.
 */
export type SupportStatus = 'IN_SUPPORT' | 'CLOSED' | null;

export type ObservationRecord = {
  id: string;
  /** 저장 응답에는 학생 id 가 없어 빈 문자열일 수 있다 */
  student_id: string;
  student: { id: string; reference: string; display_name: string } | null;
  category: Category | null;
  content: string | null;
  created_at: string;
  version: number;
  editable_until: string;
  can_edit: boolean;
  /** coded: 항목 코드로 저장한 기록 / legacy: 목록 API 처럼 분류·본문만 있는 기록 */
  format: 'coded' | 'legacy';
  observations: Selection[];
  strengths: Selection[];
  intensity: Intensity | null;
  place: Place | null;
  memo: string | null;
  support_status: SupportStatus;
};

export type ObservationPage = {
  observations: ObservationRecord[];
  next_cursor: string | null;
  has_more: boolean;
};

// ---- 코드표 ----

type FormItem = { code: string; label: string; example?: string | null };
type ObservationForm = {
  school_level: string;
  domains: { code: string; label: string; title?: string; items: FormItem[] }[];
  strengths: FormItem[];
  intensities: { code: string; label: string }[];
  places: { code: string; label: string }[];
};

const AREA_CODES = new Set<string>(AREAS.map((a) => a.code));
/** 저장 응답의 코드에 이름을 붙이려고 마지막으로 받은 코드표를 기억한다. */
let lastCatalog: ObservationCatalog = DEMO_CATALOG;

function toCatalog(form: ObservationForm): ObservationCatalog {
  const codes: ObservationCode[] = [];
  const areaTitles: ObservationCatalog['areaTitles'] = {};
  for (const d of form.domains) {
    if (!AREA_CODES.has(d.code)) continue;
    const area = d.code as AreaCode;
    areaTitles[area] = d.title || d.label;
    for (const it of d.items) codes.push({ code: it.code, category: area, label: it.label, example: it.example || null });
  }
  for (const it of form.strengths) codes.push({ code: it.code, category: STRENGTH.code, label: it.label, example: it.example || null });
  const known = <T extends string>(list: { code: string; label: string }[], defaults: Option<T>[]) => {
    const allowed = new Set<string>(defaults.map((o) => o.code));
    const picked = list.filter((o) => allowed.has(o.code)) as Option<T>[];
    return picked.length ? picked : defaults;
  };
  return {
    school_level: form.school_level,
    codes,
    areaTitles,
    intensities: known(form.intensities, DEFAULT_INTENSITIES),
    places: known(form.places, DEFAULT_PLACES),
  };
}

/** GET /api/observation-form — 로그인한 교사의 학교급 코드표 */
export async function fetchObservationCatalog(): Promise<ObservationCatalog> {
  if (!isApiConfigured) return DEMO_CATALOG;
  lastCatalog = toCatalog(await apiGet<ObservationForm>('/api/observation-form'));
  return lastCatalog;
}

// ---- 저장 ----

type CreatedRaw = {
  id: string;
  item_codes: string[];
  strength_codes: string[];
  intensity: string | null;
  place: string | null;
  memo: string;
  created_at: string;
};

/** 방금 저장한 기록. 단건 조회 API 가 없어 저장 완료 화면은 여기서 꺼내 쓴다. */
const created = new Map<string, ObservationRecord>();

function selections(codes: string[]): Selection[] {
  const byCode = new Map(lastCatalog.codes.map((c) => [c.code, c]));
  return codes.map((code) => {
    const c = byCode.get(code);
    return { code, category: c?.category ?? (code[0] as Category), label: c?.label ?? code };
  });
}

/**
 * POST /api/observations
 * 같은 Idempotency-Key 로 같은 내용을 다시 보내면 서버가 같은 기록을 돌려준다(재시도 안전).
 * `studentInfo` 는 저장 완료·시연 목록에 보일 학생 표시용이다.
 */
export async function createObservation(
  input: ObservationInput,
  idempotencyKey: string,
  studentInfo: { id: string; reference: string },
): Promise<ObservationRecord> {
  if (!isApiConfigured) return demoCreate(input, studentInfo);
  const r = await apiPost<CreatedRaw>('/api/observations', input, {
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  const obs = selections(r.item_codes);
  const record: ObservationRecord = {
    id: r.id,
    student_id: studentInfo.id,
    student: { id: studentInfo.id, reference: studentInfo.reference, display_name: input.student.name },
    category: obs[0]?.category ?? null,
    content: null,
    created_at: r.created_at,
    version: 0,
    editable_until: r.created_at,
    can_edit: false,
    format: 'coded',
    observations: obs,
    strengths: selections(r.strength_codes),
    intensity: (r.intensity as Intensity | null) ?? null,
    place: (r.place as Place | null) ?? null,
    memo: r.memo || null,
    support_status: null,
  };
  created.set(record.id, record);
  return record;
}

/** 시연 모드에서만 고칠 수 있다(서버에 고치기 API 없음). */
export async function editObservation(id: string, input: ObservationEdit): Promise<ObservationRecord> {
  if (!isApiConfigured) return demoEdit(id, input);
  throw new ApiError('EDIT_NOT_SUPPORTED', 0);
}

/** 서버에 단건 조회가 없어 이 앱에서 방금 저장한 기록만 돌려준다. 없으면 NOT_FOUND. */
export async function fetchObservation(id: string): Promise<ObservationRecord> {
  if (!isApiConfigured) return demoGet(id);
  const r = created.get(id);
  if (!r) throw new ApiError('NOT_FOUND', 404);
  return r;
}

// ---- 목록 ----

type ListRaw = {
  observations: { id: string; student_id: string; category: Category; content: string; created_at: string }[];
  next_cursor: string | null;
};

const PAGE_SIZE = 30;

/** GET /api/observations — 내 기록. `before` 는 앞 페이지의 next_cursor. 학생 이름은 학생 목록에서 붙인다. */
export async function fetchMyObservations(before?: string): Promise<ObservationPage> {
  if (!isApiConfigured) return demoList();
  const q = new URLSearchParams({ limit: String(PAGE_SIZE) });
  if (before) q.set('before', before);
  const [page, directory] = await Promise.all([
    apiGet<ListRaw>(`/api/observations?${q}`),
    fetchStudentDirectory().catch(() => []),
  ]);
  const byId = new Map(directory.map((s) => [s.id, s]));
  return {
    observations: page.observations.map((r) => {
      const s = byId.get(r.student_id);
      return {
        id: r.id,
        student_id: r.student_id,
        student: s ? { id: s.id, reference: s.reference, display_name: s.display_name } : null,
        category: r.category,
        content: r.content,
        created_at: r.created_at,
        version: 0,
        editable_until: r.created_at,
        can_edit: false,
        format: 'legacy',
        observations: [],
        strengths: [],
        intensity: null,
        place: null,
        memo: null,
        support_status: null,
      };
    }),
    next_cursor: page.next_cursor,
    has_more: page.next_cursor != null,
  };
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
  PRIMARY_AUTH_REQUIRED: '로그인이 필요해요. 다시 로그인해주세요.',
  MFA_REQUIRED: '패스키 인증이 필요해요. 다시 로그인해주세요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 기록할 수 있어요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 기록할 수 있어요.',
  FORBIDDEN: '계정 승인 전이라 관찰 기록을 남길 수 없어요.',
  NOT_FOUND: '학년·반·번호와 이름이 맞는 학생을 찾지 못했어요.',
  STUDENT_INFO_MISSING: '학생의 학년·반·번호를 알 수 없어요. 학생 찾기에서 다시 골라주세요.',
  EDIT_NOT_SUPPORTED: '저장한 기록은 고칠 수 없어요.',
  EDIT_WINDOW_CLOSED: '저장하고 5분이 지나 더 고칠 수 없어요.',
  RECORD_CHANGED: '다른 곳에서 먼저 고쳤어요. 내 기록에서 다시 열어주세요.',
  IDEMPOTENCY_CONFLICT: '이미 저장된 기록과 내용이 달라요. 다시 저장해주세요.',
  INVALID_REQUEST: '입력한 내용을 확인해주세요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 잠시 후 다시 시도해주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_UNAVAILABLE: '서버를 쓸 수 없어요. 잠시 후 다시 시도해주세요.',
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
