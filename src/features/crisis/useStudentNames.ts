import { useAsync } from '@/lib/useAsync';

import { fetchStudentName } from './received';

/** student_id 목록 → 이름 맵. 이름을 못 받은 학생은 맵에 없다. */
export function useStudentNames(ids: string[]): Record<string, string> {
  const unique = [...new Set(ids)].sort();
  const names = useAsync(
    unique.length ? `student-names:${unique.join(',')}` : null,
    async () => {
      const entries = await Promise.all(unique.map(async (id) => [id, await fetchStudentName(id)] as const));
      return Object.fromEntries(entries.filter((e): e is readonly [string, string] => e[1] != null));
    },
    () => '',
  );
  return names.state === 'ready' ? names.data : {};
}
