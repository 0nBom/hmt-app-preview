import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';

import { getDuties, type Duty, type DutyCode } from '@/constants/duties';

/** 시연용 교직원 정보 (실제로는 학교 계정 로그인 결과에서 받음) */
export const STAFF_NAME = '[교직원 이름]';

type OnboardingState = {
  dutyCodes: DutyCode[];
  /** 담임교사 학급. 입력 중인 값이라 문자열로 둔다. */
  grade: string;
  classNo: string;
  /** 서버에 이미 신청한 직무. 뒤로 갔다 다시 와도 중복 신청하지 않게 한다. */
  submittedCodes: DutyCode[];
  phone: string;
  extension: string;
  privacyAgreed: boolean;
  /** 위기 연락처가 서버에 저장됐는지. 직무 승인 전에는 서버가 막아(FORBIDDEN) false 로 남는다. */
  contactSaved: boolean;
};

type OnboardingContextValue = OnboardingState & {
  duties: Duty[];
  /** 고른 직무 중 하나라도 위기 알림을 받으면 true */
  receivesCrisisAlert: boolean;
  toggleDuty: (code: DutyCode) => void;
  setGrade: (v: string) => void;
  setClassNo: (v: string) => void;
  markSubmitted: (codes: DutyCode[]) => void;
  setPhone: (v: string) => void;
  setExtension: (v: string) => void;
  setPrivacyAgreed: (v: boolean) => void;
  setContactSaved: (v: boolean) => void;
  reset: () => void;
};

const initialState: OnboardingState = {
  dutyCodes: [],
  grade: '',
  classNo: '',
  submittedCodes: [],
  phone: '',
  extension: '',
  privacyAgreed: true,
  contactSaved: false,
};

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<OnboardingState>(initialState);

  const value = useMemo<OnboardingContextValue>(() => {
    const patch = (p: Partial<OnboardingState>) => setState((s) => ({ ...s, ...p }));
    const duties = getDuties(state.dutyCodes);
    return {
      ...state,
      duties,
      receivesCrisisAlert: duties.some((d) => d.receivesCrisisAlert),
      toggleDuty: (code) =>
        setState((s) => ({
          ...s,
          dutyCodes: s.dutyCodes.includes(code)
            ? s.dutyCodes.filter((c) => c !== code)
            : [...s.dutyCodes, code],
        })),
      setGrade: (grade) => patch({ grade }),
      setClassNo: (classNo) => patch({ classNo }),
      markSubmitted: (codes) =>
        setState((s) => ({ ...s, submittedCodes: [...new Set([...s.submittedCodes, ...codes])] })),
      setPhone: (phone) => patch({ phone }),
      setExtension: (extension) => patch({ extension }),
      setPrivacyAgreed: (privacyAgreed) => patch({ privacyAgreed }),
      setContactSaved: (contactSaved) => patch({ contactSaved }),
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
