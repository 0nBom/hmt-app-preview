export type RoleId = 'counselor' | 'homeroom' | 'vicePrincipal' | 'staff';

export type Role = {
  id: RoleId;
  name: string;
  description: string;
  /** 위기 알림을 받는 직무면 연락처 단계를 거친다 */
  receivesCrisisAlert: boolean;
};

export const ROLES: readonly Role[] = [
  {
    id: 'counselor',
    name: '전문상담교사',
    description: '자해·자살 위기 알림, 사례 담당',
    receivesCrisisAlert: true,
  },
  {
    id: 'homeroom',
    name: '담임교사',
    description: '우리 반 현황, 연락 두절 알림',
    receivesCrisisAlert: true,
  },
  {
    id: 'vicePrincipal',
    name: '교감',
    description: '위기 알림 총괄, 학대 신고 처리',
    receivesCrisisAlert: true,
  },
  {
    id: 'staff',
    name: '그 밖의 교직원',
    description: '교과·행정·보건·급식·보안관 등',
    receivesCrisisAlert: false,
  },
];

export function getRole(id: RoleId): Role {
  return ROLES.find((r) => r.id === id) ?? ROLES[0];
}
