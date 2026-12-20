/**
 * 회의 알림함. 기준: dev 서버 openapi.json, hmt-backend hmt/application/convocations.py
 * - GET  /api/me/meeting-notifications?before&unread_only  → { notifications, next_cursor } 최신순 50건
 * - GET  /api/me/meeting-notifications/unread-count        → { unread_count }
 * - POST /api/me/meeting-notifications/{id}/ack            본인 알림 확인. 보기만 해서는 확인되지 않는다
 * - GET  /api/me/meeting-review-signals?before             → { signals, next_cursor } 최신순 50건
 *        같은 관찰이 기준 횟수만큼 쌓여 생긴 "회의 소집 검토" 알림. 실제 일정은 따로 잡는다
 *        meeting.generate·meeting.write 권한이 없으면 403 FORBIDDEN (받을 대상이 아님)
 * 두 목록 모두 before 에 앞 페이지의 next_cursor 를 넘긴다. 없는 커서는 422 INVALID_REQUEST
 * - GET  /api/me/meeting-review-signals/unread-count
 * - POST /api/me/meeting-review-signals/{id}/ack
 */
import { ApiError, apiGet, apiPost } from '@/lib/api/client';

export type MeetingNoticeKind = 'CONVOKED' | 'UPDATED' | 'CANCELLED';

/** OPEN: 검토 필요, CONVOKED: 회의를 잡음, REVIEWED: 회의를 마쳐 검토가 끝남 */
export type MeetingReviewState = 'OPEN' | 'CONVOKED' | 'REVIEWED';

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
  /** 강도별로 필요한 기록 수 (예전 min_authors 를 대신한다) */
  low_count: number;
  medium_count: number;
  high_count: number;
  /** 같은 선생님의 여러 기록을 따로 셀지 */
  allow_repeat: boolean;
  record_count: number;
  author_count: number;
  state: MeetingReviewState | string;
  meeting_id: string | null;
  created_at: string;
  acknowledged_at: string | null;
};

export type MeetingNotificationPage = { notifications: MeetingNotification[]; next_cursor: string | null };
export type MeetingReviewPage = { signals: MeetingReviewSignal[]; next_cursor: string | null };

export function fetchMeetingNotifications(before?: string): Promise<MeetingNotificationPage> {
  const q = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiGet(`/api/me/meeting-notifications${q}`);
}

export function fetchMeetingReviewSignals(before?: string): Promise<MeetingReviewPage> {
  const q = before ? `?before=${encodeURIComponent(before)}` : '';
  return apiGet(`/api/me/meeting-review-signals${q}`);
}

/** 확인하지 않은 회의 알림 수 (소집 알림 + 소집 검토 알림). 한쪽을 못 받으면 0으로 센다 */
export async function fetchMeetingUnreadCount(): Promise<{ notices: number; reviews: number }> {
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

/** 소집 검토 상태 표시. 검토 필요는 OPEN 일 때만 */
export function reviewStateLabel(state: string): { text: string; open: boolean } | null {
  if (state === 'OPEN') return { text: '검토 필요', open: true };
  if (state === 'CONVOKED') return { text: '회의 잡힘', open: false };
  if (state === 'REVIEWED') return { text: '검토 끝남', open: false };
  return null;
}

/** 소집 검토를 받을 직무가 아님(403). 오류가 아니라 목록을 숨긴다 */
export const isReviewNotAllowed = (e: unknown) => e instanceof ApiError && e.code === 'FORBIDDEN';

/** 무효한 커서(422). 첫 페이지부터 다시 불러야 한다 */
export const isInvalidCursor = (e: unknown) => e instanceof ApiError && e.code === 'INVALID_REQUEST';
