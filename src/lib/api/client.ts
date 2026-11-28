import { Platform } from 'react-native';

/**
 * hmt-backend 공통 클라이언트.
 *
 * 백엔드 규칙 (hmt/api/middleware.py):
 * - 세션과 flow는 HTTP-only 쿠키로 관리한다. 앱은 쿠키를 직접 다루지 않고 credentials: 'include'로 보낸다.
 * - GET/HEAD/OPTIONS 외 요청은 Origin 헤더가 서버 설정(HMT_ORIGIN)과 같아야 하고,
 *   /api/auth/bootstrap 에서 받은 X-CSRF-Token 을 보내야 한다.
 * - 오류 응답은 { code: string } 형식이다.
 */

const API_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');
/** 서버의 HMT_ORIGIN 값. 비우면 API_URL 을 쓴다. */
const API_ORIGIN = (process.env.EXPO_PUBLIC_API_ORIGIN ?? API_URL)?.replace(/\/+$/, '');

const TIMEOUT_MS = 15_000;

/** API 주소가 없으면 시연 모드(서버 호출 없이 진행)로 동작한다. */
export const isApiConfigured = !!API_URL;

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
  if (!API_URL) throw new ApiError('API_NOT_CONFIGURED', 0);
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

async function parse<T>(res: Response): Promise<T> {
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const code =
      data && typeof data === 'object' && 'code' in data && typeof data.code === 'string'
        ? data.code
        : 'HTTP_' + res.status;
    throw new ApiError(code, res.status);
  }
  return data as T;
}

async function fetchCsrfToken(): Promise<string> {
  const res = await send('/api/auth/bootstrap', { method: 'GET' });
  const { csrf_token } = await parse<{ csrf_token: string }>(res);
  csrfToken = csrf_token;
  return csrf_token;
}

export async function apiGet<T>(path: string): Promise<T> {
  return parse<T>(await send(path, { method: 'GET' }));
}

async function write<T>(
  method: 'POST' | 'PUT' | 'DELETE',
  path: string,
  body: unknown,
  retried = false,
): Promise<T> {
  const token = csrfToken ?? (await fetchCsrfToken());
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-CSRF-Token': token,
  };
  // 브라우저는 Origin 을 직접 붙인다(덮어쓸 수 없음). 네이티브 fetch 는 붙이지 않으므로 직접 넣는다.
  if (Platform.OS !== 'web' && API_ORIGIN) headers.Origin = API_ORIGIN;

  try {
    return await parse<T>(await send(path, { method, headers, body: JSON.stringify(body) }));
  } catch (e) {
    // flow 쿠키가 만료됐거나 바뀌었으면 토큰을 다시 받아 한 번만 재시도한다.
    if (!retried && e instanceof ApiError && e.code === 'CSRF_REJECTED') {
      csrfToken = null;
      return write<T>(method, path, body, true);
    }
    throw e;
  }
}

export function apiPost<T>(path: string, body: unknown): Promise<T> {
  return write<T>('POST', path, body);
}

export function apiPut<T>(path: string, body: unknown): Promise<T> {
  return write<T>('PUT', path, body);
}

export function apiDelete<T>(path: string): Promise<T> {
  return write<T>('DELETE', path, {});
}
