/**
 * 웹 "앱 연결" QR 링크: https://<앱 링크 도메인>/app/connect#code=<일회용 코드 43자>
 * (hmt-backend docs/qr-app-login.md)
 *
 * 앱 안 스캐너와 시스템 카메라로 열린 링크가 같은 함수를 쓴다.
 * EXPO_PUBLIC_APP_LINK_ORIGIN 을 정하면 그 주소의 링크만 받는다. 비우면(개발 중) https 이고 경로가 맞으면 받는다.
 * 코드는 비밀값이라 로그에 남기지 않는다.
 */

const APP_LINK_ORIGIN = process.env.EXPO_PUBLIC_APP_LINK_ORIGIN?.replace(/\/+$/, '').toLowerCase();

// https://호스트[:포트]/app/connect[/]#...  (쿼리는 받지 않는다. 코드는 fragment 에만 있다)
const LINK = /^(https:\/\/[^/?#\s]+)\/app\/connect\/?#([^\s]*)$/i;
const CODE = /^[A-Za-z0-9_-]{43}$/;

export function parseAppConnectLink(data: string): string | null {
  const m = LINK.exec(data.trim());
  if (!m) return null;
  const [, origin, fragment] = m;
  if (APP_LINK_ORIGIN && origin.toLowerCase() !== APP_LINK_ORIGIN) return null;
  for (const part of fragment.split('&')) {
    const [key, value] = part.split('=');
    if (key === 'code' && value && CODE.test(value)) return value;
  }
  return null;
}

// 시스템 카메라로 열린 링크의 코드를 로그인 화면에 넘긴다. 화면 주소(파라미터)에 남기지 않으려고 메모리로만 전달한다.
// 로그인 화면이 이미 떠 있으면 바로 넘기고, 아니면 화면이 열릴 때 한 번 꺼내 간다.
let pendingCode: string | null = null;
const listeners = new Set<(code: string) => void>();

export function setPendingConnectCode(code: string) {
  if (listeners.size) {
    for (const listener of listeners) listener(code);
  } else {
    pendingCode = code;
  }
}

/** 넘겨받은 코드를 꺼낸다. 한 번 꺼내면 비운다. */
export function takePendingConnectCode(): string | undefined {
  const code = pendingCode ?? undefined;
  pendingCode = null;
  return code;
}

/** 로그인 화면이 떠 있는 동안 새 링크 코드를 받는다. 구독을 푸는 함수를 돌려준다. */
export function onConnectCode(listener: (code: string) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
