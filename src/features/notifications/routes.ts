import type { Href } from 'expo-router';

/**
 * 푸시 data 와 화면 연결. 백엔드와 맞춘 계약:
 * - { type: "crisis_alert" }
 * - { type: "meeting_convocation" }  회의 소집·변경·취소와 "소집 검토" 요청이 같은 type 으로 온다
 * 푸시에는 알림 ID·학생 정보를 담지 않으므로 목록 화면을 열고, 사용자가 거기서 고른다.
 * 회의 푸시는 두 가지를 함께 보여주는 회의 알림함을 연다. 회의 목록(/meeting)에는 소집 검토 요청이 없다.
 */
export function hrefForNotification(data: unknown): Href | null {
  if (!data || typeof data !== 'object') return null;
  const { type } = data as { type?: unknown };
  if (type === 'crisis_alert') return '/crisis/inbox';
  if (type === 'meeting_convocation') return '/meeting/notifications';
  return null;
}

// 로그인을 마치기 전에 알림을 누르면 바로 열지 않고 기억해 뒀다가, 탭 화면에 들어온 뒤 연다.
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

/** 로그인을 마치고 탭 화면에 들어온 직후 한 번 꺼낸다 */
export function takePendingHref(): Href | null {
  const href = pending;
  pending = null;
  return href;
}
