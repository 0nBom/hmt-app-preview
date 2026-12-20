/**
 * 관찰 기록 API. 기준: hmt-backend hmt/api/routers/observations.py, docs/observation-update.md
 * - GET    /api/observation-form          학교급에 맞는 코드표(장소 포함)
 * - POST   /api/observations              기록 저장 (Idempotency-Key 헤더, 학생은 학년·반·번호·이름으로 지정)
 * - GET    /api/observations/mine         내가 쓴 기록(현재 학년도 활성 학적, 최신순, limit·offset)
 * - GET    /api/observations/{id}         기록 상세. 본인 기록이거나 열람 권한이 있으면 볼 수 있다.
 * - PUT    /api/observations/{id}         본인 기록 고치기. 학생 정보를 뺀 전체 값 + version
 * - DELETE /api/observations/{id}?version 본인 기록 지우기. 204
 * - GET    /api/observations/{id}/photos/{photo_id}  첨부 사진(JPEG). 기록 열람 권한과 학교망 접속이 필요하다.
 *
 * 내 기록은 서버 목록을 그대로 쓴다. 웹에서 쓴 기록, 앱을 다시 설치하거나 휴대폰을 바꾸기 전에 쓴 기록도 보인다.
 * 고치기·지우기는 본인 기록에만 있다. 다른 곳에서 먼저 고쳤으면 서버가 409 RECORD_CHANGED 를 주고,
 * 화면은 최신 기록을 다시 읽어 보여 준다.
 */
import { fetchStudentDirectory } from '@/features/students/api';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut, onSessionReset } from '@/lib/api/client';
import {
  AREAS,
  DEFAULT_INTENSITIES,
  DEFAULT_PLACES,
  FALLBACK_CATALOG,
  OTHER_PLACE,
  STRENGTH,
  type AreaCode,
  type Category,
  type Intensity,
  type ObservationCatalog,
  type ObservationCode,
  type Option,
  type Place,
} from './catalog';

/** 기록 대상 학생. 서버는 학생 id 가 아니라 현재 학적(학년·반·번호)과 이름으로 찾는다. */
export type ObservationStudent = { grade: number; class_no: number; student_no: number; name: string };

export type ObservationData = {
  item_codes: string[];
  strength_codes: string[];
  intensity: Intensity | null;
  place: Place | null;
  /** place 가 '기타'(OTHER)일 때만 1~100자. 다른 장소면 null */
  place_other: string | null;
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
/**
 * 고치기 요청 형식. 학생 정보는 보내지 않고 지금 version 을 함께 보낸다.
 * photo 를 빼면 기존 사진 유지, null 이면 사진 제거, 값이 있으면 교체. observed_at 은 바꿀 때만 넣는다.
 */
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
  /** 서버 기록 버전(1부터). 고치기·지우기에 그대로 보낸다 */
  version: number;
  /** 본인 기록이라 고치기·지우기를 보여도 되는지. 내 기록 목록·방금 저장한 기록만 true */
  can_edit: boolean;
  /** coded: 항목 코드로 저장한 기록 / legacy: 목록 API 처럼 분류·본문만 있는 기록 */
  format: 'coded' | 'legacy';
  observations: Selection[];
  strengths: Selection[];
  intensity: Intensity | null;
  place: Place | null;
  place_other: string | null;
  memo: string | null;
  /** 첨부 사진. 사진이 없거나 교외 접속이라 볼 수 없으면 has_photo 가 false, photo_id 가 null */
  has_photo: boolean;
  photo_id: string | null;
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
  // 장소는 서버가 준 목록을 거르지 않고 그대로 쓴다(운동장·화장실·담벼락·강당처럼 늘어난 장소도 보이게)
  const places = (form.places ?? []).filter((o) => o?.code && o.label);
  return {
    school_level: form.school_level,
    codes,
    areaTitles,
    intensities: known(form.intensities, DEFAULT_INTENSITIES),
    places: places.length ? places : DEFAULT_PLACES,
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

/** ObservationResult (POST·PUT 응답) */
type ResultRaw = {
  id: string;
  item_codes: string[];
  strength_codes: string[];
  intensity: string | null;
  place: string | null;
  place_other?: string | null;
  version?: number;
  memo: string;
  created_at: string;
  observed_at?: string | null;
  has_photo?: boolean;
  photo_id?: string | null;
  catalog_snapshot?: CatalogSnapshot | null;
};

/** ObservationRecord (조회 응답) */
type RecordRaw = ResultRaw & { student_id: string; academic_year: number };

type StudentInfo = { id: string; reference: string; display_name: string };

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

function photoOf(r: ResultRaw): Pick<ObservationRecord, 'has_photo' | 'photo_id'> {
  const visible = !!r.has_photo && !!r.photo_id;
  return { has_photo: visible, photo_id: visible ? r.photo_id! : null };
}

/** 첨부 사진 주소. 볼 수 있는 사진이 없으면 null */
export function observationPhotoPath(r: Pick<ObservationRecord, 'id' | 'has_photo' | 'photo_id'>): string | null {
  if (!r.has_photo || !r.photo_id) return null;
  return `/api/observations/${encodeURIComponent(r.id)}/photos/${encodeURIComponent(r.photo_id)}`;
}

function toRecord(r: ResultRaw, studentId: string, student: StudentInfo | null, own: boolean): ObservationRecord {
  const obs = selections(r.item_codes, r.catalog_snapshot);
  return {
    id: r.id,
    student_id: studentId,
    student,
    category: obs[0]?.category ?? null,
    content: null,
    created_at: r.created_at,
    observed_at: r.observed_at || r.created_at,
    version: r.version ?? 1,
    can_edit: own,
    format: 'coded',
    observations: obs,
    strengths: selections(r.strength_codes, r.catalog_snapshot),
    intensity: (r.intensity as Intensity | null) ?? null,
    place: r.place ?? null,
    place_other: r.place_other ?? null,
    memo: r.memo || null,
    ...photoOf(r),
    support_status: null,
  };
}

/**
 * 서버로 보낼 본문. 기타가 아니면 place_other 를 빼고(null), 기타면 앞뒤 공백을 지운 값을 보낸다.
 * 어려움 항목이 없는 기록(강점만)은 강도를 보내지 않는다. 강도는 어려움의 정도다.
 */
function body(data: ObservationData) {
  const other = data.place === OTHER_PLACE ? (data.place_other ?? '').trim() || null : null;
  return {
    item_codes: data.item_codes,
    strength_codes: data.strength_codes,
    intensity: data.item_codes.length ? data.intensity : null,
    place: data.place,
    place_other: other,
    memo: data.memo,
    // 관찰 시각은 고를 때만 보낸다(생략: 새 기록은 저장 시각, 고치기는 기존 시각 유지)
    ...(data.observed_at && { observed_at: data.observed_at }),
  };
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
  const r = await apiPost<ResultRaw>(
    '/api/observations',
    { ...body(input), student: input.student, ...(input.photo && { photo: input.photo }) },
    { headers: { 'Idempotency-Key': idempotencyKey } },
  );
  const record = toRecord(
    r,
    studentInfo.id,
    { id: studentInfo.id, reference: studentInfo.reference, display_name: input.student.name },
    true,
  );
  created.set(record.id, record);
  return record;
}

/**
 * PUT /api/observations/{id} — 본인 기록 고치기. 항목·강점·장소·강도·메모를 통째로 바꾼다.
 * 관찰 시각은 넣었을 때만 바꾼다. photo 는 키를 빼면 기존 사진 유지, null 이면 제거, 값이 있으면 교체한다.
 * 다른 곳에서 먼저 고쳤으면 409 RECORD_CHANGED.
 */
export async function editObservation(
  id: string,
  input: ObservationEdit,
  previous: ObservationRecord,
): Promise<ObservationRecord> {
  const r = await apiPut<ResultRaw>(`/api/observations/${encodeURIComponent(id)}`, {
    ...body(input),
    version: input.version,
    ...(input.photo !== undefined && { photo: input.photo }),
  });
  const record = toRecord(r, previous.student_id, previous.student, true);
  created.set(record.id, record);
  return record;
}

/**
 * DELETE /api/observations/{id}?version= — 본인 기록 지우기(204). 조회·통계에서 빠진다.
 * 확정된 회의 자료는 그때 내용 그대로 남는다. 다른 곳에서 먼저 고쳤으면 409 RECORD_CHANGED.
 */
export async function deleteObservation(id: string, version: number): Promise<void> {
  await apiDelete(`/api/observations/${encodeURIComponent(id)}?version=${encodeURIComponent(String(version))}`);
  created.delete(id);
}

async function studentsById() {
  const directory = await fetchStudentDirectory().catch(() => []);
  return new Map(directory.map((s) => [s.id, s]));
}

/**
 * 기록 상세. 서버에서 받아 열람 권한을 그때 확인한다. 본인 기록·열람 권한 밖·없는 기록은 NOT_FOUND.
 * own: 내 기록에서 연 기록(고치기·지우기를 보인다). fresh: 방금 저장한 값 대신 서버의 최신 값을 받는다.
 */
export async function fetchObservation(
  id: string,
  { own = false, fresh = false }: { own?: boolean; fresh?: boolean } = {},
): Promise<ObservationRecord> {
  const just = created.get(id);
  if (just && !fresh) return { ...just, can_edit: own || just.can_edit };
  await ensureCatalog();
  const [r, byId] = await Promise.all([
    apiGet<RecordRaw>(`/api/observations/${encodeURIComponent(id)}`),
    studentsById(),
  ]);
  const record = toRecord(r, r.student_id, byId.get(r.student_id) ?? null, own || !!just);
  if (just) created.set(id, record);
  return record;
}

// ---- 목록 ----

/** 내 기록 한 페이지 크기 */
const MY_PAGE_SIZE = 20;

/**
 * GET /api/observations/mine?limit&offset — 내가 쓴 기록(현재 학년도 활성 학적, 최신순).
 * 웹에서 쓴 기록과 다른 휴대폰·재설치 전에 쓴 기록도 함께 온다. `before` 는 앞 페이지의 next_cursor(offset).
 */
export async function fetchMyObservations(before?: string): Promise<ObservationPage> {
  const offset = Math.max(0, Number(before) || 0);
  await ensureCatalog();
  const q = new URLSearchParams({ limit: String(MY_PAGE_SIZE), offset: String(offset) });
  const [page, byId] = await Promise.all([
    apiGet<{ rows: RecordRaw[]; has_more: boolean }>(`/api/observations/mine?${q}`),
    studentsById(),
  ]);
  const observations = page.rows.map((r) => toRecord(r, r.student_id, byId.get(r.student_id) ?? null, true));
  const next = page.has_more ? String(offset + page.rows.length) : null;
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
    observations: page.rows.map((r) => toRecord(r, r.student_id, byId.get(r.student_id) ?? null, false)),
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
  FORBIDDEN: '지금은 관찰 기록을 쓸 권한이 없어요. 학교 관리자에게 확인해주세요.',
  NOT_FOUND: '학년·반·번호와 이름이 맞는 학생을 찾지 못했어요.',
  STUDENT_INFO_MISSING: '학생의 학년·반·번호를 알 수 없어요. 학생 찾기에서 다시 골라주세요.',
  RECORD_CHANGED: '다른 곳에서 먼저 고쳤어요. 최신 내용을 다시 불러왔어요. 확인한 뒤 다시 저장해주세요.',
  PLACE_OTHER_REQUIRED: '기타 장소를 적어주세요.',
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
