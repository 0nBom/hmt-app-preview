import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { isApiConfigured } from '@/lib/api/client';
import { fetchSession } from './api';

/** 로그인한 계정. 서버 세션은 HTTP-only 쿠키라 앱은 표시용 값만 들고 있는다. */
type AuthContextValue = {
  loginId: string | null;
  setLoginId: (v: string | null) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loginId, setLoginId] = useState<string | null>(null);

  // 앱을 새로 열거나 웹에서 새로고침하면 메모리가 비므로, 남아 있는 서버 세션에서 아이디를 다시 읽는다
  useEffect(() => {
    if (!isApiConfigured) return;
    let alive = true;
    fetchSession().then(
      (s) => alive && setLoginId((cur) => cur ?? s.login_id),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  const value = useMemo(() => ({ loginId, setLoginId }), [loginId]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
