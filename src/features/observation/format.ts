import type { ObservationRecord, Selection, SupportStatus } from './api';
import { AREAS, STRENGTH } from './catalog';

const ORDER = [...AREAS, STRENGTH].map((a) => a.code as string);
/** 서버는 코드 알파벳순으로 주므로 화면에서는 영역 순서(L·E·B·H·F)로 다시 정렬한다. */
const byArea = (list: Selection[]) =>
  [...list].sort(
    (a, b) => ORDER.indexOf(a.category) - ORDER.indexOf(b.category) || a.code.localeCompare(b.code),
  );

const areaName = (code: string | null) =>
  [...AREAS, STRENGTH].find((a) => a.code === code)?.name ?? '관찰';

/** "오늘" · "10월 8일" */
export function recordDate(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (d.toDateString() === now.toDateString()) return '오늘';
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

/**
 * 목록 한 줄 요약.
 * 항목이 하나면 "H01 결석·지각 잦음", 여러 개면 "E01, B03 · 강점 S02".
 */
export function recordCodes(r: ObservationRecord): string {
  if (r.format === 'legacy') {
    const text = (r.content ?? '').replace(/\s+/g, ' ');
    return `${areaName(r.category)} · ${text.length > 24 ? `${text.slice(0, 24)}…` : text}`;
  }
  const obs = byArea(r.observations);
  const all = [...obs, ...r.strengths];
  if (all.length === 1) return `${all[0].code} ${all[0].label}`;
  const parts = [];
  if (obs.length) parts.push(obs.map((c) => c.code).join(', '));
  if (r.strengths.length) parts.push(`강점 ${r.strengths.map((c) => c.code).join(', ')}`);
  return parts.join(' · ');
}

/** 저장 완료 문구의 항목 이름: "위축·표정 어두움, 또래 고립" */
export function recordLabels(r: ObservationRecord): string {
  if (r.format === 'legacy') return areaName(r.category);
  return byArea(r.observations.length ? r.observations : r.strengths)
    .map((c) => c.label)
    .join(', ');
}

type Tone = 'gray' | 'blue' | 'green';
type BadgeInfo = { label: string; tone: Tone; description: string };

/** 7. 내 기록 상태 피드백. 백엔드 지원 상태 연동 전에는 모두 '전달됨'이다. */
export const SUPPORT_BADGE: Record<NonNullable<SupportStatus> | 'NONE', BadgeInfo> = {
  NONE: { label: '전달됨', tone: 'gray', description: '지원팀에 기록이 전달됐어요.' },
  IN_SUPPORT: { label: '지원 중', tone: 'blue', description: '지원팀이 살펴보고 있어요.' },
  CLOSED: { label: '마무리', tone: 'green', description: '지원이 마무리됐어요.' },
};

/** 모르는 상태 값이 와도 '전달됨'으로 보여준다. */
export function supportBadge(status: SupportStatus | string | null | undefined): BadgeInfo {
  return (status && SUPPORT_BADGE[status as keyof typeof SUPPORT_BADGE]) || SUPPORT_BADGE.NONE;
}
