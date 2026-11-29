import type { Href } from 'expo-router';

/**
 * 푸시 data 와 화면 연결. 백엔드와 맞춘 계약:
 * - { type: "crisis_alert", id }
 * - { type: "meeting_convocation", event: "created" | "updated" | "cancelled", id }
 * 학생 정보는 푸시에 담지 않으므로 화면이 id 로 상세 API 를 다시 부른다.
 */
export function hrefForNotification(data: unknown): Href | null {
  if (!data || typeof data !== 'object') return null;
  const { type, id } = data as { type?: unknown; id?: unknown };
  if (typeof id !== 'string' || !id) return null;
  if (type === 'crisis_alert') return { pathname: '/crisis/inbox/[alertId]', params: { alertId: id } };
  if (type === 'meeting_convocation') return { pathname: '/meeting/[convocationId]', params: { convocationId: id } };
  return null;
}

// 로그인·잠금 해제 전에 알림을 누르면 바로 열지 않고 기억해 뒀다가, 탭 화면에 들어온 뒤 연다.
let unlocked = false;
let pending: Href | null = null;

export function markUnlocked() {
  unlocked = true;
}

export function markLocked() {
  unlocked = false;
}

export function isUnlocked() {
  return unlocked;
}

export function setPendingHref(href: Href) {
  pending = href;
}

/** 잠금 해제 직후 한 번 꺼낸다 */
export function takePendingHref(): Href | null {
  const href = pending;
  pending = null;
  return href;
}
