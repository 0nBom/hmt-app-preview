import { router } from 'expo-router';
import { useState } from 'react';

import type { DutyCode } from '@/constants/duties';
import { ApiError, apiPost, isApiConfigured } from '@/lib/api/client';
import { useOnboarding } from './OnboardingContext';

export type DutyRequestInput = {
  duty_codes: DutyCode[];
  /** HOMEROOM 을 신청할 때만 필요하다 (1~3) */
  grade?: number;
  /** HOMEROOM 을 신청할 때만 필요하다 (1~50) */
  class_no?: number;
};

export type DutyRequestResult = {
  requests: { id: string; duty_code: DutyCode }[];
};

/** POST /api/me/duty-requests — 직무별로 PENDING 신청이 하나씩 생긴다. */
export function requestDuties(input: DutyRequestInput): Promise<DutyRequestResult> {
  return apiPost<DutyRequestResult>('/api/me/duty-requests', input);
}

export const GRADE_RANGE = { min: 1, max: 3 } as const;
export const CLASS_RANGE = { min: 1, max: 50 } as const;

function inRange(value: string, range: { min: number; max: number }) {
  if (!/^\d+$/.test(value)) return false;
  const n = Number(value);
  return n >= range.min && n <= range.max;
}

export const isValidGrade = (v: string) => inRange(v, GRADE_RANGE);
export const isValidClassNo = (v: string) => inRange(v, CLASS_RANGE);

const MESSAGES: Record<string, string> = {
  AUTHENTICATION_REQUIRED: '로그인이 필요해요. 다시 로그인한 뒤 신청해주세요.',
  MFA_REQUIRED: '추가 인증이 필요해요. 다시 로그인한 뒤 신청해주세요.',
  FORBIDDEN: '계정 승인 전이라 직무를 신청할 수 없어요.',
  DUTY_ALREADY_REQUESTED: '이미 신청했거나 승인된 직무가 있어요. 선택을 확인해주세요.',
  INVALID_DUTY: '신청할 수 없는 직무가 있어요.',
  INVALID_CLASS: '담임 학년과 반을 확인해주세요.',
  INVALID_REQUEST: '입력한 내용을 확인해주세요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 잠시 후 다시 시도해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

export function dutyRequestErrorMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : '';
  return MESSAGES[code] ?? '직무 신청에 실패했어요. 잠시 후 다시 시도해주세요.';
}

/**
 * 직무 신청의 마지막 단계에서 호출한다. 성공하면 승인 대기 화면으로 이동한다.
 * EXPO_PUBLIC_API_URL 이 없으면 서버 호출 없이 시연 모드로 넘어간다.
 */
export function useSubmitDutyRequest() {
  const { dutyCodes, submittedCodes, grade, classNo, markSubmitted } = useOnboarding();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (submitting) return;
    setError(null);

    const pending = dutyCodes.filter((c) => !submittedCodes.includes(c));
    if (pending.length === 0 || !isApiConfigured) {
      markSubmitted(pending);
      router.push('/onboarding/pending');
      return;
    }

    const input: DutyRequestInput = { duty_codes: pending };
    if (pending.includes('HOMEROOM')) {
      input.grade = Number(grade);
      input.class_no = Number(classNo);
    }

    setSubmitting(true);
    try {
      const result = await requestDuties(input);
      markSubmitted(result.requests.map((r) => r.duty_code));
      router.push('/onboarding/pending');
    } catch (e) {
      setError(dutyRequestErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return { submit, submitting, error };
}
