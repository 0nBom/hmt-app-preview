import { DUTIES, type DutyCode } from '@/constants/duties';

const pad = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** "11월 26일 (목) 15:30" */
export function meetingTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** 직무 코드 → "교감 · 전문상담교사". 모르는 코드는 그대로 보여준다 */
export function dutyNames(codes: readonly string[]): string {
  return codes.map((c) => DUTIES.find((d) => d.code === (c as DutyCode))?.name ?? c).join(' · ');
}
