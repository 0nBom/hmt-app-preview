import { useAsync } from '@/lib/useAsync';
import { fetchObservation, observationErrorMessage } from './api';

/** 고칠 기록을 불러온다. id 가 없으면 새 기록이다(idle). */
export function useObservationRecord(id: string | undefined) {
  return useAsync(
    id ? `observation:${id}` : null,
    () => fetchObservation(id!),
    (e) => observationErrorMessage(e, '기록을 불러오지 못했어요.'),
  );
}
