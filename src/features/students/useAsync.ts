import { useEffect, useState } from 'react';

type Result<T> = { key: string; data?: T; error?: Error };

/**
 * 화면 진입 시(또는 deps가 바뀔 때) 한 번 불러오는 간단한 비동기 상태.
 * 결과에 deps 키를 붙여 두고, 현재 키와 다르면 로딩 중으로 본다.
 * 세션이 끝난 오류(AUTHENTICATION_REQUIRED 등)는 api/client 가 감지해 AuthProvider 가 로그인 화면으로 보낸다.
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
