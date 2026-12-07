import { DUTIES, type DutyCode } from '@/constants/duties';

const pad = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토'];

/** "11월 26일 (목) 15:30" */
export function meetingTime(iso: string): string {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 (${WEEKDAYS[d.getDay()]}) ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * 상세의 "참석" 칸. 서버는 교직원 ID 로 소집하고 직무 배열은 비워 준다.
 * 참석자 이름은 관리자만 볼 수 있으므로 본인이 참석 대상이라는 것과 인원만 보여준다.
 */
export function attendanceLabel(c: { duty_codes: readonly string[]; participant_ids?: readonly string[] }): string {
  const n = c.participant_ids?.length ?? 0;
  const people = n > 1 ? `나를 포함해 ${n}명` : '나 (참석 대상)';
  return c.duty_codes.length > 0 ? `${dutyNames(c.duty_codes)} · ${people}` : people;
}

/** 직무 코드 → "교감 · 전문상담교사". 모르는 코드는 그대로 보여준다 */
export function dutyNames(codes: readonly string[]): string {
  return codes.map((c) => DUTIES.find((d) => d.code === (c as DutyCode))?.name ?? c).join(' · ');
}

/** 오늘이면 "오늘 14:05", 아니면 "12월 3일 14:05" */
export function reviewTime(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return d.toDateString() === now.toDateString() ? `오늘 ${hm}` : `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm}`;
}
