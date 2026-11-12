import { useAsync } from '@/lib/useAsync';
import { fetchObservationCatalog, observationErrorMessage } from './api';

/** 학생의 학교급에 맞는 관찰 코드표를 불러온다. */
export function useObservationCatalog(studentId: string) {
  return useAsync(
    `catalog:${studentId}`,
    () => fetchObservationCatalog(studentId),
    (e) => observationErrorMessage(e, '항목을 불러오지 못했어요.'),
  );
}
