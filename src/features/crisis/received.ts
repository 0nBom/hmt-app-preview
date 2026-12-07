/**
 * 받은 위기 알림 (수신자 화면·푸시 알림용).
 * 서버 호출은 ./api 의 fetchReceivedCrisisAlerts·acknowledgeCrisisAlert 를 그대로 쓰고,
 * 여기서는 시연 데이터·단건 찾기·표시용 값만 더한다.
 */
import { ApiError, isApiConfigured } from '@/lib/api/client';
import { fetchStudentDirectory } from '@/features/students/api';

import {
  acknowledgeCrisisAlert,
  CRISIS_CODES,
  fetchReceivedCrisisAlerts,
  fetchUnreadCrisisCount,
  type CrisisCode,
  type ReceivedCrisisAlert,
} from './api';

export type ReceivedAlert = ReceivedCrisisAlert;
export type ReceivedAlertPage = { alerts: ReceivedAlert[]; next_cursor: string | null };

/** 코드 → 이름. 수신함 응답에는 코드만 오므로 화면 표시에 쓴다. */
export const CRISIS_LABELS = Object.fromEntries(CRISIS_CODES.map((c) => [c.code, c.label])) as Record<
  CrisisCode,
  string
>;

/** C03~C05: 아동학대 의심. 교직원은 신고의무자다. */
export const isAbuseSuspected = (code: CrisisCode) => code === 'C03' || code === 'C04' || code === 'C05';

/** 받은 위기 알림함. 최신순, before 는 이전 페이지의 next_cursor */
export function fetchReceivedAlerts(before?: string): Promise<ReceivedAlertPage> {
  if (!isApiConfigured) return Promise.resolve({ alerts: DEMO_INBOX, next_cursor: null });
  return fetchReceivedCrisisAlerts(before);
}

/** 확인하지 않은 받은 알림 수. 불러온 페이지가 아니라 서버 전체 기준이다. */
export async function fetchUnreadCount(): Promise<number> {
  if (!isApiConfigured) return DEMO_INBOX.filter((a) => !a.acknowledged_at).length;
  return (await fetchUnreadCrisisCount()).unread_count;
}

/** 무효한 커서(422). 직무·권한이 바뀌었으니 첫 페이지부터 다시 불러야 한다. */
export const isInvalidCursor = (e: unknown) => e instanceof ApiError && e.code === 'INVALID_REQUEST';

/** 처음부터 찾을 때 넘겨 볼 최대 페이지 수 (푸시·회의에서 열 때) */
const SCAN_PAGES = 5;

/**
 * 받은 알림 한 건. 수신자용 단건 API가 없어 수신함 페이지를 다시 받아 찾는다.
 * 매번 서버에서 다시 받으므로 지금 수신 권한이 없으면 찾지 못한다.
 *
 * page: 목록에서 그 항목이 들어 있던 페이지의 커서 (첫 페이지면 ''). 커서는 항목 기준이라 새 알림이 와도
 * 같은 페이지를 다시 받을 수 있다. 그래서 '더 보기'로 깊이 들어간 항목도 연다.
 * 커서가 무효(권한 변경)거나 그 페이지에 없으면 처음부터 SCAN_PAGES 페이지까지 찾는다.
 */
export async function fetchReceivedAlert(id: string, page?: string): Promise<ReceivedAlert> {
  if (page !== undefined) {
    try {
      const found = (await fetchReceivedAlerts(page || undefined)).alerts.find((a) => a.id === id);
      if (found) return found;
    } catch (e) {
      if (!isInvalidCursor(e)) throw e;
    }
  }
  let before: string | undefined;
  for (let i = 0; i < SCAN_PAGES; i++) {
    const res = await fetchReceivedAlerts(before);
    const found = res.alerts.find((a) => a.id === id);
    if (found) return found;
    if (!res.next_cursor) break;
    before = res.next_cursor;
  }
  throw new ApiError('NOT_FOUND', 404);
}

/** 수신 확인. 이미 확인했으면 처음 확인한 시각을 그대로 돌려준다. */
export function acknowledgeReceivedAlert(id: string): Promise<{ id: string; acknowledged_at: string }> {
  if (!isApiConfigured) return Promise.resolve(demoAck(id));
  return acknowledgeCrisisAlert(id);
}

/** 학생 이름. 수신함 응답에는 student_id 만 있어서 학생 목록에서 찾는다. 못 찾으면 null */
export async function fetchStudentName(studentId: string): Promise<string | null> {
  if (!isApiConfigured) return DEMO_STUDENT_NAMES[studentId] ?? null;
  try {
    const students = await fetchStudentDirectory();
    return students.find((s) => s.id === studentId)?.display_name ?? null;
  } catch {
    return null;
  }
}

// ---- 시연 모드 ----

const DEMO_STUDENT_NAMES: Record<string, string> = {
  'demo-student-1': '정○○',
  'demo-student-2': '한○○',
};

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

/** 시연용 수신함 */
const DEMO_INBOX: ReceivedAlert[] = [
  {
    id: 'demo-received-2',
    student_id: 'demo-student-1',
    crisis_code: 'C03',
    content: 'C03 신체 학대 의심',
    created_at: minutesAgo(12),
    delivery_stage: 'SECONDARY',
    acknowledged_at: null,
  },
  {
    id: 'demo-received-1',
    student_id: 'demo-student-2',
    crisis_code: 'C07',
    content: 'C07 가출·연락 두절',
    created_at: minutesAgo(60 * 26),
    delivery_stage: 'PRIMARY',
    acknowledged_at: minutesAgo(60 * 25),
  },
];

function demoAck(id: string) {
  const alert = DEMO_INBOX.find((a) => a.id === id);
  if (!alert) throw new ApiError('NOT_FOUND', 404);
  alert.acknowledged_at ??= new Date().toISOString();
  return { id, acknowledged_at: alert.acknowledged_at };
}
