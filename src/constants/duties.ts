/**
 * 직무 코드는 hmt-backend 의 duties 테이블과 같다
 * (migrations/versions/a1c4e7f20b13_school_admin_configuration.py).
 */
export type DutyCode =
  | 'COUNSELOR'
  | 'HOMEROOM'
  | 'PRINCIPAL'
  | 'HEAD_TEACHER'
  | 'SCHOOL_VIOLENCE'
  | 'CHILD_ABUSE'
  | 'OTHER_STAFF';

export type Duty = {
  code: DutyCode;
  name: string;
  description: string;
  /**
   * 위기 알림을 받는 직무. '그 밖의 교직원'을 뺀 모든 직무가 받는다. 이 직무를 고르면 연락처 단계를 거친다.
   * 실제 수신 여부는 학교 관리자의 위기 알림 대상 설정(crisis_routes)을 따르는 서버 기준이다.
   */
  receivesCrisisAlert: boolean;
};

export const DUTIES: readonly Duty[] = [
  {
    code: 'COUNSELOR',
    name: '전문상담교사',
    description: '자해·자살 위기 알림, 사례 담당',
    receivesCrisisAlert: true,
  },
  {
    code: 'HOMEROOM',
    name: '담임교사',
    description: '우리 반 현황, 연락 두절 알림',
    receivesCrisisAlert: true,
  },
  {
    code: 'PRINCIPAL',
    name: '교감',
    description: '위기 알림 총괄, 신고 처리, 회의 소집',
    receivesCrisisAlert: true,
  },
  {
    code: 'HEAD_TEACHER',
    name: '담당교사',
    description: '학대 의심 알림, 학교 관리 권한',
    receivesCrisisAlert: true,
  },
  {
    code: 'SCHOOL_VIOLENCE',
    name: '학교폭력담당',
    description: '학교폭력 피해 진술 알림',
    receivesCrisisAlert: true,
  },
  {
    code: 'CHILD_ABUSE',
    name: '아동폭력담당',
    description: '아동학대 의심 알림',
    receivesCrisisAlert: true,
  },
  {
    code: 'OTHER_STAFF',
    name: '그 밖의 교직원',
    description: '교과·행정·보건·급식·보안관 등',
    receivesCrisisAlert: false,
  },
];

/** 선택한 코드를 DUTIES 순서대로 돌려준다. */
export function getDuties(codes: readonly DutyCode[]): Duty[] {
  return DUTIES.filter((d) => codes.includes(d.code));
}
