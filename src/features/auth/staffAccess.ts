/**
 * 내 학교 권한. GET /api/me/staff-access
 * → { user_id, school_role, student_record_scope, receives_all_crisis_alerts, can_write_observations, can_convene_meetings }
 * 서버가 직무 승인 상태로 계산한 값이라 앱은 보여주기만 한다. 실제 허용 여부는 API 마다 서버가 다시 판단한다.
 */
import { apiGet, isApiConfigured } from '@/lib/api/client';

export type StaffAccess = {
  user_id: string;
  /** SCHOOL_ADMIN, SUPPORT_COORDINATOR, HOMEROOM, STAFF. 학교 역할이 없으면 null */
  school_role: string | null;
  /** SCHOOL: 학교 전체, HOMEROOM: 담임 반, NONE: 없음 */
  student_record_scope: string;
  receives_all_crisis_alerts: boolean;
  can_write_observations: boolean;
  can_convene_meetings: boolean;
};

export function fetchMyStaffAccess(): Promise<StaffAccess | null> {
  if (!isApiConfigured) return Promise.resolve(null);
  return apiGet<StaffAccess>('/api/me/staff-access');
}

const ROLE_LABEL: Record<string, string> = {
  SCHOOL_ADMIN: '학교 관리자',
  SUPPORT_COORDINATOR: '학생 지원 담당',
  HOMEROOM: '담임',
  STAFF: '교직원',
};

export const roleLabel = (role: string | null) => (role ? (ROLE_LABEL[role] ?? role) : '학교 역할 없음');

const SCOPE_LABEL: Record<string, string> = {
  SCHOOL: '학교 전체 학생',
  HOMEROOM: '담임 반 학생',
  NONE: '볼 수 없음',
};

export const recordScopeLabel = (scope: string) => SCOPE_LABEL[scope] ?? scope;
