import { useAsync } from '@/lib/useAsync';
import { fetchObservation, observationErrorMessage } from './api';

/**
 * 고칠 기록을 불러온다. id 가 없으면 새 기록이다(idle).
 * 고치기·지우기에는 서버의 지금 version 이 필요해서 늘 서버에서 새로 받는다.
 */
export function useObservationRecord(id: string | undefined) {
  return useAsync(
    id ? `observation:${id}` : null,
    () => fetchObservation(id!, { own: true, fresh: true }),
    (e) => observationErrorMessage(e, '기록을 불러오지 못했어요.'),
  );
}
