/**
 * 회의 알림함. 기준: dev 서버 openapi.json, hmt-backend hmt/application/convocations.py
 * - GET  /api/me/meeting-notifications?before&unread_only  → { notifications, next_cursor } 최신순 50건
 * - GET  /api/me/meeting-notifications/unread-count        → { unread_count }
 * - POST /api/me/meeting-notifications/{id}/ack            본인 알림 확인. 보기만 해서는 확인되지 않는다
 * - GET  /api/me/meeting-review-signals?before             → { signals, next_cursor }
 *        같은 관찰이 여러 선생님에게서 쌓여 생긴 "회의 소집 검토" 알림. 실제 일정은 따로 잡는다
 * - GET  /api/me/meeting-review-signals/unread-count
 * - POST /api/me/meeting-review-signals/{id}/ack
 */
import { apiGet, apiPost, isApiConfigured } from '@/lib/api/client';

export type MeetingNoticeKind = 'CONVOKED' | 'UPDATED' | 'CANCELLED';

export type MeetingNotification = {
  id: string;
  notice_id: string;
  /** 회의 소집 상세(/api/me/meeting-convocations/{id})의 id 와 같다 */
  meeting_id: string;
  version: number;
  kind: MeetingNoticeKind | string;
  /** 참석 대상에서 빠져 알림이 철회됨 */
  withdrawn: boolean;
  starts_at: string;
  ends_at: string;
  location: string;
  created_at: string;
  acknowledged_at: string | null;
  /** 지금 유효한 일정의 알림인지 (뒤에 변경되면 false) */
  current: boolean;
};

export type MeetingReviewSignal = {
  id: string;
  signal_id: string;
  student_id: string;
  enrollment_id: string;
  item_code: string;
  threshold: number;
  window_days: number;
  min_authors: number;
  record_count: number;
  author_count: number;
  /** OPEN: 검토 필요, CONVOKED: 회의를 잡음 */
  state: 'OPEN' | 'CONVOKED' | string;
  meeting_id: string | null;
  created_at: string;
  acknowledged_at: string | null;
};

export type MeetingNotificationPage = { notifications: MeetingNotification[]; next_cursor: string | null };
export type MeetingReviewPage = { signals: MeetingReviewSignal[]; next_cursor: string | null };

export function fetchMeetingNotifications(before?: string): Promise<MeetingNotificationPage> {
  if (!isApiConfigured) return Promise.resolve({ notifications: [], next_cursor: null });
  const q = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiGet(`/api/me/meeting-notifications${q}`);
}

export function fetchMeetingReviewSignals(before?: string): Promise<MeetingReviewPage> {
  if (!isApiConfigured) return Promise.resolve({ signals: [], next_cursor: null });
  const q = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiGet(`/api/me/meeting-review-signals${q}`);
}

/** 확인하지 않은 회의 알림 수 (소집 알림 + 소집 검토 알림). 한쪽을 못 받으면 0으로 센다 */
export async function fetchMeetingUnreadCount(): Promise<{ notices: number; reviews: number }> {
  if (!isApiConfigured) return { notices: 0, reviews: 0 };
  const count = (path: string) =>
    apiGet<{ unread_count: number }>(path).then(
      (r) => r.unread_count,
      () => 0,
    );
  const [notices, reviews] = await Promise.all([
    count('/api/me/meeting-notifications/unread-count'),
    count('/api/me/meeting-review-signals/unread-count'),
  ]);
  return { notices, reviews };
}

export function ackMeetingNotification(id: string) {
  return apiPost<{ id: string; acknowledged_at: string }>(
    `/api/me/meeting-notifications/${encodeURIComponent(id)}/ack`,
  );
}

export function ackMeetingReviewSignal(id: string) {
  return apiPost<{ id: string; acknowledged_at: string }>(
    `/api/me/meeting-review-signals/${encodeURIComponent(id)}/ack`,
  );
}

export function noticeKindLabel(n: MeetingNotification): string {
  if (n.withdrawn) return '참석 철회';
  if (n.kind === 'CONVOKED') return '회의 소집';
  if (n.kind === 'UPDATED') return '일정 변경';
  if (n.kind === 'CANCELLED') return '회의 취소';
  return '회의 알림';
}
