/**
 * 담임 반 기록을 쪽 단위로 모은다. 기준: backend GET /api/observations/homeroom
 *   ?limit(1~100, 기본 50)&offset(0~100000) → { rows: [{ id, student_id, academic_year, item_codes, ... }], has_more }
 *   로그인한 교사의 승인된 담임 배정으로 반을 정하고, 담당 반 학생의 현재 학적 기록을 작성자와 관계없이 최신순으로 준다.
 *   담임 배정이 없으면 403 FORBIDDEN.
 * 네트워크 호출은 하지 않는다(fetchPage 로 받는다). 그래서 앱 밖에서도 그대로 돌려 볼 수 있다.
 */
import type { Intensity } from '@/features/observation/catalog';

/** 통계에 쓰는 기록 필드. 메모는 받지만 쓰지 않는다. */
export type ClassRecord = {
  id: string;
  studentId: string;
  createdAt: Date;
  itemCodes: string[];
  strengthCodes: string[];
  intensity: Intensity | null;
};

export type RecordRaw = {
  id: string;
  student_id: string;
  item_codes: string[] | null;
  strength_codes: string[] | null;
  intensity: string | null;
  created_at: string;
};

export type RecordPage = { rows: RecordRaw[]; has_more: boolean };

/** 서버 한도(le=100) */
export const HOMEROOM_PAGE = 100;
/** 최대 쪽 수(=10,000건). 넘으면 일부만 센 통계가 되므로 오류로 알린다 */
export const HOMEROOM_MAX_PAGES = 100;

export function toClassRecord(r: RecordRaw): ClassRecord {
  return {
    id: r.id,
    studentId: r.student_id,
    createdAt: new Date(r.created_at),
    itemCodes: r.item_codes ?? [],
    strengthCodes: r.strength_codes ?? [],
    intensity: r.intensity === 'LOW' || r.intensity === 'MEDIUM' || r.intensity === 'HIGH' ? r.intensity : null,
  };
}

export type HomeroomRecords = {
  records: ClassRecord[];
  /** 명단에 없는 학생의 기록(다른 반 등). 통계에서 뺐다 */
  foreign: number;
  /** 쪽 한도에 걸려 끝까지 읽지 못했다 */
  truncated: boolean;
  pages: number;
};

/**
 * has_more 가 false 일 때까지 offset 을 넘기며 읽는다. 한 쪽이라도 실패하면 그대로 throw 한다
 * (일부만 합산한 통계를 보여주지 않는다).
 * - studentIds(이 반 명단)에 없는 student_id 는 버린다. 담임 반이 둘 이상이거나 서버 쪽 오류로 다른 반 기록이 와도 섞이지 않는다.
 * - 읽는 사이 새 기록이 생기면 offset 이 밀려 같은 기록이 다시 올 수 있어 id 로 거른다.
 */
export async function collectHomeroomRecords(
  fetchPage: (limit: number, offset: number) => Promise<RecordPage>,
  studentIds: Iterable<string>,
  { pageSize = HOMEROOM_PAGE, maxPages = HOMEROOM_MAX_PAGES } = {},
): Promise<HomeroomRecords> {
  const roster = new Set(studentIds);
  const seen = new Set<string>();
  const records: ClassRecord[] = [];
  let foreign = 0;
  let pages = 0;
  let hasMore = true;
  while (hasMore && pages < maxPages) {
    const res = await fetchPage(pageSize, pages * pageSize);
    pages++;
    for (const r of res.rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      if (!roster.has(r.student_id)) {
        foreign++;
        continue;
      }
      records.push(toClassRecord(r));
    }
    hasMore = res.has_more && res.rows.length > 0;
  }
  return { records, foreign, truncated: hasMore, pages };
}
