import { Platform } from 'react-native';

/**
 * 학맞통 클라우드 API 공통 클라이언트. 기준: 학맞통 클라우드.openapi.json (FastAPI 0.2.0)
 *
 * 백엔드 규칙:
 * - 세션과 flow는 HTTP-only 쿠키로 관리한다. 앱은 쿠키를 직접 다루지 않고 credentials: 'include'로 보낸다.
 * - GET/HEAD/OPTIONS 외 요청은 Origin 헤더가 서버 설정(HMT_ORIGIN)과 같아야 하고,
 *   /api/auth/bootstrap 에서 받은 X-CSRF-Token 을 보내야 한다.
 * - 쓰기 요청은 application/json, 본문 32 KiB 이하.
 * - 오류 응답은 { code: string } 형식이다.
 */

/** 운영 서버. .env.local 의 EXPO_PUBLIC_API_URL 로 다른 서버(팀 개발 서버 등)를 쓸 수 있다. */
const DEFAULT_API_URL = 'https://api.hmt.kro.kr';
/** 운영 서버의 HMT_ORIGIN (웹 주소) */
const DEFAULT_API_ORIGIN = 'https://hmt.kro.kr';

const envUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
export const API_URL = (envUrl || DEFAULT_API_URL).replace(/\/+$/, '');
/** 서버의 HMT_ORIGIN 값. 주소를 따로 정했으면 그 주소를, 아니면 운영 웹 주소를 쓴다. */
const API_ORIGIN = (process.env.EXPO_PUBLIC_API_ORIGIN?.trim() || (envUrl ? API_URL : DEFAULT_API_ORIGIN)).replace(
  /\/+$/,
  '',
);

const TIMEOUT_MS = 15_000;

export class ApiError extends Error {
  constructor(
    /** 서버 오류 코드. 네트워크 실패는 NETWORK_ERROR, 시간 초과는 TIMEOUT */
    readonly code: string,
    readonly status: number,
  ) {
    super(code);
    this.name = 'ApiError';
  }
}

let csrfToken: string | null = null;

async function send(path: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(API_URL + path, {
      ...init,
      credentials: 'include',
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(controller.signal.aborted ? 'TIMEOUT' : 'NETWORK_ERROR', 0);
  } finally {
    clearTimeout(timer);
  }
}

async function parse<T>(path: string, res: Response): Promise<T> {
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code =
      data && typeof data === 'object' && 'code' in data && typeof data.code === 'string'
        ? data.code
        : 'HTTP_' + res.status;
    const error = new ApiError(code, res.status);
    if (isAuthError(error) && !isSignInPath(path)) endSession();
    throw error;
  }
  return data as T;
}

async function fetchCsrfToken(): Promise<string> {
  const res = await send('/api/auth/bootstrap', { method: 'GET' });
  const { csrf_token } = await parse<{ csrf_token: string }>('/api/auth/bootstrap', res);
  csrfToken = csrf_token;
  return csrf_token;
}

export async function apiGet<T>(path: string): Promise<T> {
  return parse<T>(path, await send(path, { method: 'GET' }));
}

/**
 * 쪽 단위 GET. 서버는 다음 쪽이 있을 때만 X-Next-Offset 헤더(다음 offset)를 보낸다. 없으면 마지막 쪽이라 null.
 */
export async function apiGetPage<T>(path: string): Promise<{ data: T; nextOffset: number | null }> {
  const res = await send(path, { method: 'GET' });
  const data = await parse<T>(path, res);
  const next = Number.parseInt(res.headers.get('x-next-offset') ?? '', 10);
  return { data, nextOffset: Number.isFinite(next) && next >= 0 ? next : null };
}

/**
 * 이미지 같은 바이너리를 세션 쿠키로 받아 data: URI 로 돌려준다.
 * 이미지 컴포넌트(expo-image)의 네이티브 로더는 fetch 의 쿠키를 같이 보내지 않을 수 있어서 직접 받는다.
 * 받은 내용은 메모리에만 두고 기기 디스크에 남기지 않는다.
 */
export async function apiGetDataUri(path: string): Promise<string> {
  const res = await send(path, { method: 'GET' });
  if (!res.ok) return parse<never>(path, res);
  return toDataUri(res);
}

function toDataUri(res: Response): Promise<string> {
  return res.blob().then(
    (blob) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new ApiError('DECODE_FAILED', res.status));
        reader.readAsDataURL(blob);
      }),
  );
}

/**
 * 이미지를 받아 그릴 수 있는 형태로 돌려준다. SVG 는 Image 로 그릴 수 없어 XML 글자로, 나머지는 data: URI 로 준다.
 * 쿠키·메모리 처리는 apiGetDataUri 와 같다.
 */
export async function apiGetImage(path: string): Promise<{ svg: string } | { uri: string }> {
  const res = await send(path, { method: 'GET' });
  if (!res.ok) return parse<never>(path, res);
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('image/svg')) return { svg: await res.text() };
  return { uri: await toDataUri(res) };
}

type WriteMethod = 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type WriteOptions = { headers?: Record<string, string> };

async function write<T>(
  method: WriteMethod,
  path: string,
  body: unknown,
  options: WriteOptions = {},
  retried = false,
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...options.headers };
  headers['X-CSRF-Token'] = csrfToken ?? (await fetchCsrfToken());
  // 브라우저는 Origin 을 직접 붙인다(덮어쓸 수 없음). 네이티브 fetch 는 붙이지 않으므로 직접 넣는다.
  if (Platform.OS !== 'web') headers.Origin = API_ORIGIN;

  try {
    // 서버는 본문 없는 쓰기 요청도 application/json 을 요구한다(JSON_REQUIRED). 빈 객체를 보낸다.
    return await parse<T>(path, await send(path, { method, headers, body: JSON.stringify(body ?? {}) }));
  } catch (e) {
    // flow 쿠키가 만료됐거나 바뀌었으면 토큰을 다시 받아 한 번만 재시도한다.
    if (!retried && e instanceof ApiError && e.code === 'CSRF_REJECTED') {
      csrfToken = null;
      return write<T>(method, path, body, options, true);
    }
    throw e;
  }
}

export function apiPost<T>(path: string, body?: unknown, options?: WriteOptions): Promise<T> {
  return write<T>('POST', path, body, options);
}

export function apiPut<T>(path: string, body?: unknown, options?: WriteOptions): Promise<T> {
  return write<T>('PUT', path, body, options);
}

export function apiPatch<T>(path: string, body?: unknown, options?: WriteOptions): Promise<T> {
  return write<T>('PATCH', path, body, options);
}

export function apiDelete<T>(path: string, body?: unknown, options?: WriteOptions): Promise<T> {
  return write<T>('DELETE', path, body, options);
}

/** 다시 로그인해야 하는 오류 코드 */
export const AUTH_ERROR_CODES = new Set([
  'AUTHENTICATION_REQUIRED',
  'PRIMARY_AUTH_REQUIRED',
  'MFA_REQUIRED',
  'APP_DEVICE_REQUIRED',
  'DEVICE_PROOF_REQUIRED',
]);

export function isAuthError(e: unknown): boolean {
  return e instanceof ApiError && AUTH_ERROR_CODES.has(e.code);
}

// ---- 세션 종료 감지 ----
//
// 동시 로그인은 1개다. 다른 기기에서 로그인하면 서버가 이 기기의 세션을 파기하고,
// 그 뒤 이 기기의 요청은 401 AUTHENTICATION_REQUIRED 등으로 돌아온다.
// 어느 화면에서 받든 한 번만 sessionEndedHandler 를 불러 로그인 화면으로 보낸다.

type SessionPhase =
  /** 앱을 막 열었거나 로그인 중. 세션이 있는지 아직 모른다 */
  | 'unknown'
  /** 로그인이 끝나(READY) 학생·관찰·위기 API 를 쓰는 중 */
  | 'active'
  /** 로그아웃했거나 세션이 끝났다고 이미 알렸다 */
  | 'ended';

let sessionPhase: SessionPhase = 'unknown';
let sessionEndedHandler: (() => void) | null = null;

/** 로그인 과정의 API. 여기서 나는 인증 오류는 로그인 화면이 직접 처리한다. */
function isSignInPath(path: string) {
  return path.startsWith('/api/auth/') || path.startsWith('/api/devices/');
}

// 계정이 바뀌면 이전 계정의 학생·기록·알림이 메모리에 남으면 안 된다.
// 학생 목록처럼 메모리에 들고 있는 모듈은 여기에 비우는 함수를 등록한다.
const sessionResetters = new Set<() => void>();

/** 로그인·로그아웃·세션 종료 때 불릴 정리 함수를 등록한다. 등록을 푸는 함수를 돌려준다. */
export function onSessionReset(reset: () => void): () => void {
  sessionResetters.add(reset);
  return () => sessionResetters.delete(reset);
}

function resetSessionState() {
  for (const reset of sessionResetters) reset();
}

/** 로그인을 마쳤을 때(next = READY) 부른다. 새로 로그인한 경우 이전 계정의 상태를 비운다. */
export function markSignedIn() {
  if (sessionPhase !== 'active') resetSessionState();
  sessionPhase = 'active';
}

/** 직접 로그아웃했을 때 부른다. 이후의 인증 오류로 "로그아웃됐어요" 안내를 띄우지 않는다. */
export function markSignedOut() {
  sessionPhase = 'ended';
  csrfToken = null;
  resetSessionState();
}

export function isSessionActive() {
  return sessionPhase === 'active';
}

/** 서버 세션이 끝났다. 처음 한 번만 handler 를 부른다. */
export function endSession() {
  if (sessionPhase === 'ended') return;
  sessionPhase = 'ended';
  csrfToken = null;
  resetSessionState();
  sessionEndedHandler?.();
}

export function setSessionEndedHandler(handler: (() => void) | null) {
  sessionEndedHandler = handler;
}
