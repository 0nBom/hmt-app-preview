/**
 * Vercel 웹 미리보기용 같은 출처 API 프록시. 앱 번들이 아니라 Vercel Function 으로만 돈다.
 *
 * 브라우저 → https://<미리보기>/api/... → (vercel.json rewrite) → 이 함수 → 개발 서버 /api/...
 *
 * 개발 서버(dev.hmt.kro.kr)는 CORS 를 열어 두지 않았고, 쓰기 요청의 Origin 이 HMT_ORIGIN(웹 시안 출처
 * http://localhost:3000)과 같아야 받는다. 웹 시안(hmt-web-preview)도 같은 출처 프록시로 붙는다.
 * 그래서 브라우저는 같은 출처만 부르고, 이 함수가 Origin 을 서버가 받는 값으로 바꿔 넘긴다.
 *
 * CSRF: Origin 을 바꿔 주는 만큼, 쓰기 요청은 브라우저가 붙인 Origin 이 이 미리보기 자신일 때만 넘긴다.
 * 다른 사이트에서 이 프록시로 보낸 쓰기 요청은 서버까지 가지 않는다.
 *
 * 환경 변수(선택): HMT_API_ORIGIN(기본 https://dev.hmt.kro.kr), HMT_UPSTREAM_ORIGIN(기본 http://localhost:3000)
 */

const API_ORIGIN = (process.env.HMT_API_ORIGIN ?? 'https://dev.hmt.kro.kr').replace(/\/+$/, '');
const UPSTREAM_ORIGIN = (process.env.HMT_UPSTREAM_ORIGIN ?? 'http://localhost:3000').replace(/\/+$/, '');

/** vercel.json 이 원래 경로(/api/ 뒤)를 담아 넘기는 쿼리 이름 */
const PATH_PARAM = '__hmt_path';
/** 경로는 /api 아래 일반 경로만 받는다 (../, // 같은 것으로 다른 곳을 부르지 못하게) */
const SAFE_PATH = /^[A-Za-z0-9_\-./]+$/;

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
/** 서버로 넘기지 않는 요청 헤더. Origin 은 아래에서 따로 정한다 */
const DROP_REQUEST = new Set([
  'host',
  'origin',
  'referer',
  'connection',
  'content-length',
  'accept-encoding',
  'transfer-encoding',
  'forwarded',
]);
/** 브라우저로 돌려주지 않는 응답 헤더. fetch 가 본문을 이미 풀어 두므로 인코딩·길이는 버린다 */
const DROP_RESPONSE = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'set-cookie']);

function reject(status: number, code: string): Response {
  return Response.json({ code, message: '요청을 확인할 수 없습니다.', errors: [] }, { status });
}

/** 브라우저가 붙인 Origin 이 이 미리보기 자신인지 */
function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host');
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const path = url.searchParams.get(PATH_PARAM) ?? '';
    if (!path || !SAFE_PATH.test(path) || path.split('/').some((s) => s === '..' || s === '.' || s === '')) {
      return reject(404, 'NOT_FOUND');
    }
    url.searchParams.delete(PATH_PARAM);

    const method = request.method.toUpperCase();
    const write = !READ_METHODS.has(method);
    if (write && !isSameOrigin(request)) return reject(403, 'CSRF_REJECTED');

    const headers = new Headers();
    request.headers.forEach((value, key) => {
      const k = key.toLowerCase();
      if (DROP_REQUEST.has(k) || k.startsWith('x-vercel-') || k.startsWith('x-forwarded-') || k === 'x-real-ip') return;
      headers.set(key, value);
    });
    if (write) headers.set('origin', UPSTREAM_ORIGIN);

    let upstream: Response;
    try {
      upstream = await fetch(`${API_ORIGIN}/api/${path}${url.search}`, {
        method,
        headers,
        // 서버는 쓰기 본문을 32 KiB 까지만 받는다. 한 번에 읽어 넘긴다
        body: write ? await request.arrayBuffer() : undefined,
        redirect: 'manual',
      });
    } catch {
      return reject(502, 'UPSTREAM_UNAVAILABLE');
    }

    const out = new Headers();
    upstream.headers.forEach((value, key) => {
      if (!DROP_RESPONSE.has(key.toLowerCase())) out.set(key, value);
    });
    // 쿠키는 여러 개일 수 있어 하나씩 넘긴다. 서버 도메인에 묶인 Domain 속성은 지워 이 미리보기에 붙게 한다
    for (const cookie of upstream.headers.getSetCookie()) {
      out.append('set-cookie', cookie.replace(/;\s*Domain=[^;]*/i, ''));
    }

    // 204·304 같은 응답은 본문을 붙이면 Response 를 만들 수 없다
    const noBody = method === 'HEAD' || [101, 204, 205, 304].includes(upstream.status);
    return new Response(noBody ? null : upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: out,
    });
  },
};
