/**
 * 관찰 시각·저장 시각 표시. 기기 시간대와 관계없이 한국 시간(UTC+9, 서머타임 없음)으로 보인다.
 * - observed_at: 교사가 본 시각. 따로 고르지 않으면 서버가 저장 시각으로 둔다.
 * - created_at: 서버에 저장된 시각.
 */
const KST_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEKDAY = ['일', '월', '화', '수', '목', '금', '토'];

const two = (n: number) => String(n).padStart(2, '0');

/** 한국 시간 기준 날짜 조각. day 는 날짜 비교용 일련번호다. */
export function seoul(at: string | number | Date) {
  const t = new Date(at).getTime() + KST_MS;
  const d = new Date(t);
  return {
    y: d.getUTCFullYear(),
    m: d.getUTCMonth() + 1,
    d: d.getUTCDate(),
    hh: d.getUTCHours(),
    mm: d.getUTCMinutes(),
    wd: d.getUTCDay(),
    day: Math.floor(t / DAY_MS),
  };
}

/** "오늘" · "어제" · "12월 18일 (금)" */
export function dayLabel(at: string | number | Date, now: number = Date.now()): string {
  const p = seoul(at);
  const diff = seoul(now).day - p.day;
  if (diff === 0) return '오늘';
  if (diff === 1) return '어제';
  return `${p.m}월 ${p.d}일 (${WEEKDAY[p.wd]})`;
}

/** "10:20" */
export function clockLabel(at: string | number | Date): string {
  const p = seoul(at);
  return `${two(p.hh)}:${two(p.mm)}`;
}

/** "오늘 10:20" · "12월 18일 (금) 10:20" */
export function whenLabel(at: string | number | Date, now: number = Date.now()): string {
  return `${dayLabel(at, now)} ${clockLabel(at)}`;
}

const minuteOf = (iso: string) => Math.floor(Date.parse(iso) / 60_000);

/**
 * 기록 한 건의 시각 표시. 관찰 시각이 먼저이고, 저장 시각이 (분 단위로) 다를 때만 saved 를 준다.
 * 같은 날 저장했으면 saved 는 시:분만 보인다.
 */
export function recordTimes(
  r: { observed_at?: string | null; created_at: string },
  now: number = Date.now(),
): { observed: string; saved: string | null } {
  const observedAt = r.observed_at || r.created_at;
  const observed = whenLabel(observedAt, now);
  if (minuteOf(observedAt) === minuteOf(r.created_at)) return { observed, saved: null };
  const sameDay = seoul(observedAt).day === seoul(r.created_at).day;
  return { observed, saved: sameDay ? clockLabel(r.created_at) : whenLabel(r.created_at, now) };
}

/** 한국 시간 기준 "며칠 전 몇 시 몇 분"을 ISO(UTC)로 바꾼다. */
export function seoulTime(daysAgo: number, hh: number, mm: number, now: number = Date.now()): string {
  const today = seoul(now).day;
  return new Date((today - daysAgo) * DAY_MS + (hh * 60 + mm) * 60_000 - KST_MS).toISOString();
}
