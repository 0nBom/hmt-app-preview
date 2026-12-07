/**
 * 푸시 토큰 API. 기준: dev 서버 openapi.json
 * - GET    /api/me/push-subscription  → { registered, platform, updated_at } (토큰 원문은 주지 않음)
 * - PUT    /api/me/push-subscription  { platform: "ANDROID" | "IOS", token: "ExponentPushToken[...]" }
 *          → { registered, platform, updated_at }
 * - DELETE /api/me/push-subscription  → { state: "DELETED" }
 *
 * 서버에 경로가 없거나(404) 서버 발송이 꺼져 있으면(503 PUSH_NOT_CONFIGURED) 조용히 넘어간다.
 * 푸시는 부가 기능이라 앱 사용을 막지 않는다.
 */
import { ApiError, apiDelete, apiGet, apiPut, isApiConfigured } from '@/lib/api/client';

export type PushPlatform = 'ANDROID' | 'IOS';

const isPushUnavailable = (e: unknown) =>
  e instanceof ApiError && (e.status === 404 || e.code === 'PUSH_NOT_CONFIGURED');

export async function registerPushToken(token: string, platform: PushPlatform): Promise<void> {
  if (!isApiConfigured) return;
  try {
    await apiPut('/api/me/push-subscription', { platform, token });
  } catch (e) {
    if (isPushUnavailable(e)) return;
    throw e;
  }
}

/** 로그아웃할 때 부른다 */
export async function deletePushToken(): Promise<void> {
  if (!isApiConfigured) return;
  try {
    await apiDelete('/api/me/push-subscription');
  } catch (e) {
    if (isPushUnavailable(e)) return;
    throw e;
  }
}

export type PushSubscriptionStatus = { registered: boolean; platform: PushPlatform | string | null; updated_at: string | null };

/** 서버에 이 계정의 앱 알림 토큰이 등록돼 있는지. 서버 발송이 꺼져 있으면 null */
export async function fetchPushStatus(): Promise<PushSubscriptionStatus | null> {
  if (!isApiConfigured) return null;
  try {
    return await apiGet<PushSubscriptionStatus>('/api/me/push-subscription');
  } catch (e) {
    if (isPushUnavailable(e)) return null;
    throw e;
  }
}
