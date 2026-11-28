/**
 * 푸시 토큰 API. 백엔드에 요청한 계약 (아직 서버 미구현):
 * - PUT    /api/me/push-token  { token: "ExponentPushToken[...]", platform: "ANDROID" | "IOS" } → 204
 * - DELETE /api/me/push-token  → 204
 *
 * 서버에 경로가 없으면(404) 조용히 넘어간다. 푸시는 부가 기능이라 앱 사용을 막지 않는다.
 */
import { ApiError, apiDelete, apiPut, isApiConfigured } from '@/lib/api/client';

export type PushPlatform = 'ANDROID' | 'IOS';

export async function registerPushToken(token: string, platform: PushPlatform): Promise<void> {
  if (!isApiConfigured) return;
  try {
    await apiPut('/api/me/push-token', { token, platform });
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return;
    throw e;
  }
}

/** 로그아웃할 때 부른다 */
export async function deletePushToken(): Promise<void> {
  if (!isApiConfigured) return;
  try {
    await apiDelete('/api/me/push-token');
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return;
    throw e;
  }
}
