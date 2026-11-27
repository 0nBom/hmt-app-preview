import { router } from 'expo-router';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';

import {
  endSession,
  isApiConfigured,
  isAuthError,
  isSessionActive,
  markSignedIn,
  setSessionEndedHandler,
} from '@/lib/api/client';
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
      (s) => {
        if (!alive) return;
        setLoginId((cur) => cur ?? s.login_id);
        if (s.next === 'READY') markSignedIn();
      },
      () => {},
    );
    return () => {
      alive = false;
    };
  }, []);

  // 다른 기기에서 로그인하면 서버가 이 기기 세션을 파기한다(동시 로그인 1개).
  // 어느 화면에서든 인증 오류가 오면 api/client 가 알려주고, 여기서 로그인 화면으로 보낸다.
  useEffect(() => {
    if (!isApiConfigured) return;
    setSessionEndedHandler(() => {
      setLoginId(null);
      router.replace({ pathname: '/login', params: { notice: 'session-ended' } });
    });
    return () => setSessionEndedHandler(null);
  }, []);

  // 앱이 백그라운드에 있는 동안 세션이 끝났을 수 있다. 다시 앞으로 오면 세션을 확인한다.
  useEffect(() => {
    if (!isApiConfigured) return;
    let prev = AppState.currentState;
    const sub = AppState.addEventListener('change', (next) => {
      const cameBack = prev !== 'active' && next === 'active';
      prev = next;
      if (!cameBack || !isSessionActive()) return;
      fetchSession().then(
        (s) => {
          if (!isSessionActive()) return;
          // 오래 쉬어 재인증이 필요하면(REAUTH_REQUIRED 등) 로그인 화면이 세션을 보고 패스키 단계로 이어간다
          if (s.next !== 'READY') router.replace('/login');
        },
        (e) => {
          // 네트워크 오류는 무시한다. 다음 요청에서 다시 확인된다
          if (isAuthError(e)) endSession();
        },
      );
    });
    return () => sub.remove();
  }, []);

  const value = useMemo(() => ({ loginId, setLoginId }), [loginId]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
