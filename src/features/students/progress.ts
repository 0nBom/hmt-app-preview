/**
 * 학생 지원 진행 (GET /api/students/{id}/progress).
 * 그 학생의 사례회의 목록을 최신순으로 준다. 확정(FINALIZED)된 회의에는 지원 수준과 확정 시각이 있다.
 * 기록 열람 권한(상담 직무, 담임, 개별 배정)이 있어야 볼 수 있다.
 */
import { apiGet, isApiConfigured } from '@/lib/api/client';

export type SupportLevel = 'NONE' | 'UNIVERSAL' | 'MONITOR' | 'TARGETED' | 'INTENSIVE';

export type StudentProgress = {
  meeting_id: string;
  /** DRAFT: 회의 준비 중, FINALIZED: 확정 */
  state: string;
  support_level: SupportLevel | string | null;
  finalized_at: string | null;
};

export async function fetchStudentProgress(studentId: string): Promise<StudentProgress[]> {
  if (!isApiConfigured) return [];
  return apiGet<StudentProgress[]>(`/api/students/${encodeURIComponent(studentId)}/progress`);
}

/** 백엔드 회의록 PDF 와 같은 이름 */
export const SUPPORT_LEVEL_LABEL: Record<SupportLevel, string> = {
  NONE: '지원 없음',
  UNIVERSAL: '보편 지원',
  MONITOR: '관찰 유지',
  TARGETED: '맞춤 지원',
  INTENSIVE: '집중 지원',
};

/**
 * 태그 색: 손이 많이 가는 단계일수록 눈에 띄게.
 * strong: 파란 연한 배경 + 파란 글자 / info: 회색 배경 + 파란 글자 / muted: 회색 배경 + 회색 글자
 */
export function supportLevelTone(level: string | null): 'strong' | 'info' | 'muted' {
  if (level === 'INTENSIVE') return 'strong';
  if (level === 'TARGETED' || level === 'MONITOR') return 'info';
  return 'muted';
}

export function supportLevelLabel(level: string | null): string {
  return (level && SUPPORT_LEVEL_LABEL[level as SupportLevel]) || '미정';
}

/** 지금 지원 수준: 가장 최근에 확정된 회의 */
export function currentSupport(list: StudentProgress[]): StudentProgress | null {
  return (
    [...list]
      .filter((p) => p.state === 'FINALIZED' && p.finalized_at)
      .sort((a, b) => Date.parse(b.finalized_at!) - Date.parse(a.finalized_at!))[0] ?? null
  );
}
