import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { isAuthError } from '@/lib/api/client';

type Result<T> = { key: string; data?: T; error?: Error };

/**
 * 화면 진입 시(또는 deps가 바뀔 때) 한 번 불러오는 간단한 비동기 상태.
 * 결과에 deps 키를 붙여 두고, 현재 키와 다르면 로딩 중으로 본다.
 * 로그인이 끝난 오류(AUTHENTICATION_REQUIRED 등)면 로그인 화면으로 보낸다.
 */
export function useAsync<T>(load: () => Promise<T>, deps: readonly (string | number)[]) {
  const key = deps.join('|');
  const [result, setResult] = useState<Result<T> | null>(null);

  useEffect(() => {
    let alive = true;
    load().then(
      (data) => alive && setResult({ key, data }),
      (error: Error) => {
        if (!alive) return;
        setResult({ key, error });
        // 세션이 없거나 끝났으면 로그인 화면으로 (lib/useAsync 와 같은 처리)
        if (isAuthError(error)) router.replace('/login');
      },
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const fresh = result?.key === key;
  return {
    data: fresh ? result.data : undefined,
    error: fresh ? result.error : undefined,
    loading: !fresh,
  };
}
