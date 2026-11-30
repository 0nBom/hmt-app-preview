import type { ObservationRecord } from '@/features/observation/api';
import { parseStudentReference } from '@/features/students/api';
import type { StudentRef } from '@/features/students/student';

/**
 * 내 기록(최신순)에서 학생을 겹치지 않게 앞에서부터 고른다.
 * 서버 reference 는 학번(예: 20312)이라 학년·반·번호로 풀어 쓴다. 시연 데이터는 "2-3" 형식이다.
 * 학번을 풀지 못한 학생은 바로 기록할 수 없어(저장에 학년·반·번호 필요) 넣지 않는다.
 */
export function recentStudents(records: readonly ObservationRecord[], limit = 4): StudentRef[] {
  const seen = new Set<string>();
  const out: StudentRef[] = [];
  const sorted = [...records].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  for (const r of sorted) {
    if (!r.student || seen.has(r.student_id)) continue;
    seen.add(r.student_id);
    const ref = r.student.reference;
    const parsed = parseStudentReference(ref);
    const [, grade, classNo] = /^(\d+)-(\d+)$/.exec(ref) ?? [];
    if (!parsed && !(grade && classNo)) continue;
    out.push({
      id: r.student_id,
      name: r.student.display_name,
      ...(parsed ?? { grade: Number(grade), classNo: Number(classNo) }),
    });
    if (out.length >= limit) break;
  }
  return out;
}
