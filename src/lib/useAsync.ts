import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';

import { isAuthError } from '@/lib/api/client';

export type AsyncState<T> =
  | { state: 'idle' }
  | { state: 'loading' }
  | { state: 'error'; message: string; error: unknown }
  | { state: 'ready'; data: T; refreshing: boolean };

type Stored<T> = { key: string; attempt: number; value: AsyncState<T> };

/**
 * key 가 바뀌거나 reload 하면 load 를 다시 부른다. key 가 null 이면 부르지 않는다(idle).
 * reload 중에는 이전 데이터를 그대로 보여주고 refreshing 만 true 로 둔다.
 * 세션이 없거나 만료된 오류(AUTHENTICATION_REQUIRED 등)면 로그인 화면으로 보낸다.
 */
export function useAsync<T>(
  key: string | null,
  load: () => Promise<T>,
  errorMessage: (e: unknown) => string,
) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Stored<T> | null>(null);

  useEffect(() => {
    if (key == null) return;
    let alive = true;
    load()
      .then((data): AsyncState<T> => ({ state: 'ready', data, refreshing: false }))
      .catch((error): AsyncState<T> => ({ state: 'error', message: errorMessage(error), error }))
      .then((value) => {
        if (!alive) return;
        setResult({ key, attempt, value });
        if (value.state === 'error' && isAuthError(value.error)) router.replace('/login');
      });
    return () => {
      alive = false;
    };
    // load·errorMessage 는 key 로 식별한다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  let current: AsyncState<T>;
  if (key == null) current = { state: 'idle' };
  else if (result?.key !== key) current = { state: 'loading' };
  else if (result.attempt === attempt) current = result.value;
  else if (result.value.state === 'ready') current = { ...result.value, refreshing: true };
  else current = { state: 'loading' };
  return { ...current, reload };
}
