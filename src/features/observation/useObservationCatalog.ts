import { ApiError } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';
import { fetchObservationCatalog, observationErrorMessage } from './api';

const FALLBACK = '관찰 항목을 불러오지 못했어요.';

/** 로그인한 교사의 학교급에 맞는 관찰 코드표를 불러온다. */
export function useObservationCatalog() {
  return useAsync(
    'observation-form',
    () => fetchObservationCatalog(),
    // NOT_FOUND 문구("학생을 찾지 못했어요")는 저장할 때 뜻이라 코드표를 못 받았을 때는 쓰지 않는다
    (e) => (e instanceof ApiError && e.code === 'NOT_FOUND' ? FALLBACK : observationErrorMessage(e, FALLBACK)),
  );
}
