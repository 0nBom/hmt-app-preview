import { parseAppConnectLink, setPendingConnectCode } from '@/features/auth/appLink';

/**
 * 시스템 카메라로 웹 "앱 연결" QR을 찍어 앱이 열리면(https://<앱 링크 도메인>/app/connect#code=…)
 * 코드를 꺼내 로그인 화면으로 보낸다. 코드가 화면 주소에 남지 않게 메모리로만 넘긴다.
 * 그 밖의 링크(알림 등)는 그대로 둔다.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  const code = parseAppConnectLink(path);
  if (!code) return path;
  setPendingConnectCode(code);
  return '/login';
}
