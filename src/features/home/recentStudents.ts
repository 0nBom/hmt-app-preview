import type { ObservationRecord } from '@/features/observation/api';
import type { StudentRef } from '@/features/students/student';

/**
 * 내 기록(최신순)에서 학생을 겹치지 않게 앞에서부터 고른다.
 * 서버의 reference 는 학번(예: 20312)이라 학년·반을 알 수 없다. 시연 데이터의 "2-3" 형식일 때만 쓴다.
 */
export function recentStudents(records: readonly ObservationRecord[], limit = 4): StudentRef[] {
  const seen = new Set<string>();
  const out: StudentRef[] = [];
  const sorted = [...records].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const r of sorted) {
    if (seen.has(r.student_id)) continue;
    seen.add(r.student_id);
    const ref = r.student?.reference;
    const [, grade, classNo] = /^(\d+)-(\d+)$/.exec(ref ?? '') ?? [];
    out.push({
      id: r.student_id,
      name: r.student?.display_name ?? '학생',
      ...(grade && classNo ? { grade: Number(grade), classNo: Number(classNo) } : { reference: ref }),
    });
    if (out.length >= limit) break;
  }
  return out;
}
