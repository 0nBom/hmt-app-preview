/**
 * 관찰 기록 API. 기준: hmt-backend hmt/api/routers/observations.py
 * - GET  /api/observation-form          학교급에 맞는 코드표
 * - POST /api/observations              기록 저장 (Idempotency-Key 헤더, 학생은 학년·반·번호·이름으로 지정)
 * - GET  /api/observations/{id}         기록 상세. 열람 권한(상담 직무·담임·개별 배정) 밖이거나
 *                                       현재 학년도 기록이 아니면 404. 작성자라는 사실만으로는 볼 수 없다.
 * - PUT  /api/observations/{id}         본인 기록 고치기. version 과 전체 내용, photo 는 생략=유지·null=제거
 * - GET  /api/observations/{id}/photos/{photo_id}  첨부 사진(JPEG). 기록 열람 권한과 학교망 접속이 필요하다.
 *
 * 서버에는 '내가 쓴 기록 목록'이 없다(GET /api/observations 는 405). 그래서 이 기기에서 저장한 기록의
 * ID만 계정별로 남겨 두고(myRecords.ts) 내 기록 화면은 그 ID를 서버에서 하나씩 다시 받는다.
 * 고치기(PUT)는 사진 유지·교체·제거까지 보낼 수 있지만, 서버 기록은 아직 can_edit 이 false 라 화면에서 열리지 않는다.
 */
import { currentUserId } from '@/features/auth/api';
import { fetchStudentDirectory } from '@/features/students/api';
import { ApiError, apiGet, apiPatch, apiPost, apiPut, onSessionReset } from '@/lib/api/client';
import {
  AREAS,
  DEFAULT_INTENSITIES,
  DEFAULT_PLACES,
  FALLBACK_CATALOG,
  STRENGTH,
  type AreaCode,
  type Category,
  type Intensity,
  type ObservationCatalog,
  type ObservationCode,
  type Option,
  type Place,
} from './catalog';
import { listMyRecordIds, rememberMyRecord } from './myRecords';

/** 기록 대상 학생. 서버는 학생 id 가 아니라 현재 학적(학년·반·번호)과 이름으로 찾는다. */
export type ObservationStudent = { grade: number; class_no: number; student_no: number; name: string };

export type ObservationData = {
  item_codes: string[];
  strength_codes: string[];
  intensity: Intensity | null;
  place: Place | null;
  memo: string;
  /**
   * 관찰 시각(ISO). 새 기록에서 생략하면 서버가 저장 시각으로 둔다. 고치기에서 생략하면 기존 시각을 유지한다.
   * 지금보다 늦거나 이번 학적 시작 전이면 서버가 422(INVALID_REQUEST)로 막는다.
   */
  observed_at?: string;
};

/**
 * 관찰 장면 사진 한 장. JPEG·PNG 원본 4 MiB·2천만 화소 이하를 data URL 접두사 없이 표준 Base64로 보낸다.
 * 서버는 방향을 보정하고 메타데이터를 지운 JPEG로 저장한다. 학생 증명사진·사례회의 사진과는 따로 다룬다.
 */
export type ObservationPhotoUpload = { mime: 'image/jpeg' | 'image/png'; content_base64: string };

/** 새 기록. 사진은 없으면 보내지 않는다 */
export type ObservationInput = ObservationData & { student: ObservationStudent; photo?: ObservationPhotoUpload };
/** 고치기 요청 형식. photo 를 빼면 기존 사진 유지, null 이면 사진 제거, 값이 있으면 교체. observed_at 은 바꿀 때만 넣는다. */
export type ObservationEdit = ObservationData & { version: number; photo?: ObservationPhotoUpload | null };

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
  /** 저장 시각 */
  created_at: string;
  /** 관찰 시각. 따로 고르지 않았으면 저장 시각과 같다. */
  observed_at: string;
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
  /** 첨부 사진. 사진이 없거나 교외 접속이라 볼 수 없으면 has_photo 가 false, photo_id 가 null */
  has_photo: boolean;
  photo_id: string | null;
  support_status: SupportStatus;
  /** 내가 저장했지만 지금 권한으로는 열 수 없는 기록(서버 404). 내용 없이 저장 시각만 있다. */
  unavailable?: boolean;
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
let lastCatalog: ObservationCatalog = FALLBACK_CATALOG;
let catalogLoaded = false;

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
  lastCatalog = toCatalog(await apiGet<ObservationForm>('/api/observation-form'));
  catalogLoaded = true;
  return lastCatalog;
}

/** 코드에 이름을 붙이기 전에 코드표를 한 번은 받아 둔다. 실패하면 코드 그대로 보인다. */
async function ensureCatalog() {
  if (!catalogLoaded) await fetchObservationCatalog().catch(() => undefined);
}

/** 관찰 항목 코드 → 이름 ("E01" → "위축·표정 어두움"). 코드표를 못 받으면 코드 그대로 */
export async function observationCodeLabels(codes: string[]): Promise<Record<string, string>> {
  await ensureCatalog();
  return Object.fromEntries(selections(codes).map((s) => [s.code, s.label]));
}

// ---- 저장 ----

/** 기록 당시 항목표. 코드표가 바뀌어도 과거 기록은 이 이름으로 보인다. 이전 기록은 null 일 수 있다. */
type CatalogSnapshot = {
  school_level: string;
  domains: { code: string; items: FormItem[] }[];
  strengths: FormItem[];
};

type CreatedRaw = {
  id: string;
  item_codes: string[];
  strength_codes: string[];
  intensity: string | null;
  place: string | null;
  memo: string;
  created_at: string;
  version?: number;
  has_photo?: boolean;
  photo_id?: string | null;
  observed_at?: string | null;
  catalog_snapshot?: CatalogSnapshot | null;
};

/**
 * 이번 로그인에서 방금 저장한 기록. 저장 완료 화면에 바로 보여 주려고 잠깐 들고 있다
 * (작성자에게 열람 권한이 없을 수 있어 서버 상세로는 못 받을 수 있다). 계정이 바뀌면 비운다.
 */
const created = new Map<string, ObservationRecord>();
onSessionReset(() => {
  created.clear();
  catalogLoaded = false;
  lastCatalog = FALLBACK_CATALOG;
});

/**
 * 코드 → 이름. 기록 당시 항목표(catalog_snapshot)를 먼저 쓰고, 없을 때만 지금 코드표를 쓴다.
 */
function selections(codes: string[], snapshot?: CatalogSnapshot | null): Selection[] {
  const byCode = new Map<string, { category: Category; label: string }>(lastCatalog.codes.map((c) => [c.code, c]));
  for (const d of snapshot?.domains ?? []) {
    if (!AREA_CODES.has(d.code)) continue;
    for (const it of d.items) byCode.set(it.code, { category: d.code as AreaCode, label: it.label });
  }
  for (const it of snapshot?.strengths ?? []) byCode.set(it.code, { category: STRENGTH.code, label: it.label });
  return codes.map((code) => {
    const c = byCode.get(code);
    return { code, category: c?.category ?? (code[0] as Category), label: c?.label ?? code };
  });
}

/**
 * POST /api/observations
 * 같은 Idempotency-Key 로 같은 내용을 다시 보내면 서버가 같은 기록을 돌려준다(재시도 안전).
 * `studentInfo` 는 저장 완료 화면에 보일 학생 표시용이다.
 */
export async function createObservation(
  input: ObservationInput,
  idempotencyKey: string,
  studentInfo: { id: string; reference: string },
): Promise<ObservationRecord> {
  const r = await apiPost<CreatedRaw>('/api/observations', input, {
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  const obs = selections(r.item_codes, r.catalog_snapshot);
  const record: ObservationRecord = {
    id: r.id,
    student_id: studentInfo.id,
    student: { id: studentInfo.id, reference: studentInfo.reference, display_name: input.student.name },
    category: obs[0]?.category ?? null,
    content: null,
    created_at: r.created_at,
    observed_at: r.observed_at || r.created_at,
    version: r.version ?? 0,
    editable_until: r.created_at,
    can_edit: false,
    format: 'coded',
    observations: obs,
    strengths: selections(r.strength_codes, r.catalog_snapshot),
    intensity: (r.intensity as Intensity | null) ?? null,
    place: (r.place as Place | null) ?? null,
    memo: r.memo || null,
    ...photoOf(r),
    support_status: null,
  };
  created.set(record.id, record);
  // 내 기록 화면에서 다시 찾을 수 있게 ID만 남긴다. 실패해도 저장은 끝났다
  await currentUserId()
    .then((uid) => rememberMyRecord(uid, { id: record.id, at: record.created_at }))
    .catch(() => undefined);
  return record;
}

function photoOf(r: CreatedRaw): Pick<ObservationRecord, 'has_photo' | 'photo_id'> {
  const visible = !!r.has_photo && !!r.photo_id;
  return { has_photo: visible, photo_id: visible ? r.photo_id! : null };
}

/**
 * PUT /api/observations/{id} — 본인 기록 고치기. 항목·강점·장소·강도·메모는 전체 교체한다.
 * photo 는 키를 빼면 기존 사진 유지, null 이면 제거, 값이 있으면 교체한다(JSON.stringify 가 undefined 키를 뺀다).
 * 응답에는 학생 정보가 없어 고치기 전 기록의 학생 표시를 이어 쓴다.
 */
export async function editObservation(
  id: string,
  input: ObservationEdit,
  before?: ObservationRecord | null,
): Promise<ObservationRecord> {
  const r = await apiPut<CreatedRaw>(`/api/observations/${encodeURIComponent(id)}`, input);
  const obs = selections(r.item_codes);
  const record: ObservationRecord = {
    ...(before ?? unavailableRecord(r.id, r.created_at)),
    id: r.id,
    category: obs[0]?.category ?? null,
    version: r.version ?? input.version,
    format: 'coded',
    observations: obs,
    strengths: selections(r.strength_codes),
    intensity: (r.intensity as Intensity | null) ?? null,
    place: (r.place as Place | null) ?? null,
    memo: r.memo || null,
    ...photoOf(r),
    unavailable: undefined,
  };
  if (created.has(record.id)) created.set(record.id, record);
  return record;
}

/** 첨부 사진 주소. 볼 수 있는 사진이 없으면 null */
export function observationPhotoPath(r: Pick<ObservationRecord, 'id' | 'has_photo' | 'photo_id'>): string | null {
  if (!r.has_photo || !r.photo_id) return null;
  return `/api/observations/${encodeURIComponent(r.id)}/photos/${encodeURIComponent(r.photo_id)}`;
}

type RecordRaw = CreatedRaw & { student_id: string; academic_year: number };

function fromServer(r: RecordRaw, student: { id: string; reference: string; display_name: string } | null): ObservationRecord {
  const obs = selections(r.item_codes, r.catalog_snapshot);
  return {
    id: r.id,
    student_id: r.student_id,
    student,
    category: obs[0]?.category ?? null,
    content: null,
    created_at: r.created_at,
    observed_at: r.observed_at || r.created_at,
    version: r.version ?? 0,
    editable_until: r.created_at,
    can_edit: false,
    format: 'coded',
    observations: obs,
    strengths: selections(r.strength_codes, r.catalog_snapshot),
    intensity: (r.intensity as Intensity | null) ?? null,
    place: (r.place as Place | null) ?? null,
    memo: r.memo || null,
    ...photoOf(r),
    support_status: null,
  };
}

async function studentsById() {
  const directory = await fetchStudentDirectory().catch(() => []);
  return new Map(directory.map((s) => [s.id, s]));
}

/**
 * 기록 상세. 방금 저장한 기록(저장 완료 화면)이 아니면 서버에서 받아 열람 권한을 그때 확인한다.
 * 권한 밖·없는 기록은 NOT_FOUND.
 */
export async function fetchObservation(id: string): Promise<ObservationRecord> {
  const just = created.get(id);
  if (just) return just;
  await ensureCatalog();
  const [r, byId] = await Promise.all([
    apiGet<RecordRaw>(`/api/observations/${encodeURIComponent(id)}`),
    studentsById(),
  ]);
  return fromServer(r, byId.get(r.student_id) ?? null);
}

// ---- 목록 ----

/** 한 번에 서버에서 다시 받는 기록 수. 기록마다 요청이 하나씩 나간다. */
const PAGE_SIZE = 10;

function unavailableRecord(id: string, at: string): ObservationRecord {
  return {
    id,
    student_id: '',
    student: null,
    category: null,
    content: null,
    created_at: at,
    observed_at: at,
    version: 0,
    editable_until: at,
    can_edit: false,
    format: 'legacy',
    observations: [],
    strengths: [],
    intensity: null,
    place: null,
    memo: null,
    has_photo: false,
    photo_id: null,
    support_status: null,
    unavailable: true,
  };
}

/**
 * 내 기록(최근 30일, 최신순). 이 기기에서 저장한 기록 ID를 서버에서 하나씩 다시 받는다.
 * `before` 는 앞 페이지의 next_cursor. 지금 권한으로 열 수 없는 기록은 unavailable 로 돌려준다.
 */
export async function fetchMyObservations(before?: string): Promise<ObservationPage> {
  const entries = await listMyRecordIds(await currentUserId());
  const start = Math.max(0, Number(before) || 0);
  const slice = entries.slice(start, start + PAGE_SIZE);
  await ensureCatalog();
  const byId = await studentsById();
  const observations = await Promise.all(
    slice.map(async (e) => {
      try {
        const r = await apiGet<RecordRaw>(`/api/observations/${encodeURIComponent(e.id)}`);
        return fromServer(r, byId.get(r.student_id) ?? null);
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return unavailableRecord(e.id, e.at);
        throw err;
      }
    }),
  );
  const next = start + PAGE_SIZE < entries.length ? String(start + PAGE_SIZE) : null;
  return { observations, next_cursor: next, has_more: next != null };
}

export type StudentObservationPage = { observations: ObservationRecord[]; next_offset: number | null };

const STUDENT_PAGE_SIZE = 20;

/**
 * GET /api/students/{id}/observations?limit&offset — 한 학생의 이번 학년도 관찰기록 (최신순).
 * 상담 직무, 그 반 담임, 개별 배정만 볼 수 있다. 작성자 정보는 주지 않는다.
 */
export async function fetchStudentObservations(studentId: string, offset = 0): Promise<StudentObservationPage> {
  await ensureCatalog();
  const q = new URLSearchParams({ limit: String(STUDENT_PAGE_SIZE), offset: String(offset) });
  const [page, byId] = await Promise.all([
    apiGet<{ rows: RecordRaw[]; has_more: boolean }>(
      `/api/students/${encodeURIComponent(studentId)}/observations?${q}`,
    ),
    studentsById(),
  ]);
  return {
    observations: page.rows.map((r) => fromServer(r, byId.get(r.student_id) ?? null)),
    next_offset: page.has_more ? offset + page.rows.length : null,
  };
}

/**
 * PATCH /api/observations/{id}/critical { is_critical } — 중대 기록으로 표시하거나 해제한다.
 * 학교 관리자만 할 수 있다(그 밖에는 403). 중대 기록은 일반 기록보다 오래 보관된다.
 * 서버가 지금 표시 여부를 조회 응답에 주지 않아, 앱은 이번에 바꾼 결과만 알 수 있다.
 */
export async function setObservationCritical(id: string, critical: boolean): Promise<void> {
  await apiPatch(`/api/observations/${encodeURIComponent(id)}/critical`, { is_critical: critical });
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
  MFA_REQUIRED: '2차 인증이 필요해요. 다시 로그인해주세요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 기록할 수 있어요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 기록할 수 있어요.',
  FORBIDDEN: '계정 승인 전이라 관찰 기록을 남길 수 없어요.',
  NOT_FOUND: '학년·반·번호와 이름이 맞는 학생을 찾지 못했어요.',
  STUDENT_INFO_MISSING: '학생의 학년·반·번호를 알 수 없어요. 학생 찾기에서 다시 골라주세요.',
  EDIT_NOT_SUPPORTED: '저장한 기록은 고칠 수 없어요.',
  EDIT_WINDOW_CLOSED: '저장하고 5분이 지나 더 고칠 수 없어요.',
  RECORD_CHANGED: '다른 곳에서 먼저 고쳤어요. 내 기록에서 다시 열어주세요.',
  IDEMPOTENCY_CONFLICT: '이미 저장된 기록과 내용이 달라요. 다시 저장해주세요.',
  BODY_TOO_LARGE: '사진이 너무 커요. 4MB 이하 사진으로 다시 붙여주세요.',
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
