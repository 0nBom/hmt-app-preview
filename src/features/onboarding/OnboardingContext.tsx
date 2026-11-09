import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { getRole, type Role, type RoleId } from '@/constants/roles';

/** 시연용 교직원 정보 (실제로는 학교 계정 로그인 결과에서 받음) */
export const STAFF_NAME = '[교직원 이름]';

type OnboardingState = {
  deviceRegistered: boolean;
  roleId: RoleId;
  phone: string;
  extension: string;
  privacyAgreed: boolean;
};

type OnboardingContextValue = OnboardingState & {
  role: Role;
  setDeviceRegistered: (v: boolean) => void;
  setRoleId: (id: RoleId) => void;
  setPhone: (v: string) => void;
  setExtension: (v: string) => void;
  setPrivacyAgreed: (v: boolean) => void;
  reset: () => void;
};

const initialState: OnboardingState = {
  deviceRegistered: false,
  roleId: 'counselor',
  phone: '',
  extension: '',
  privacyAgreed: true,
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OnboardingState>(initialState);

  const value = useMemo<OnboardingContextValue>(() => {
    const patch = (p: Partial<OnboardingState>) => setState((s) => ({ ...s, ...p }));
    return {
      ...state,
      role: getRole(state.roleId),
      setDeviceRegistered: (deviceRegistered) => patch({ deviceRegistered }),
      setRoleId: (roleId) => patch({ roleId }),
      setPhone: (phone) => patch({ phone }),
      setExtension: (extension) => patch({ extension }),
      setPrivacyAgreed: (privacyAgreed) => patch({ privacyAgreed }),
      reset: () => setState(initialState),
    };
  }, [state]);

  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding() {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useOnboarding must be used within OnboardingProvider');
  return ctx;
}
