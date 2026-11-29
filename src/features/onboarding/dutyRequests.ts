import { router } from 'expo-router';
import { useState } from 'react';

import type { DutyCode } from '@/constants/duties';
import { saveCrisisContact } from '@/features/crisis/api';
import { ApiError, apiPost, isApiConfigured } from '@/lib/api/client';
import { useOnboarding } from './OnboardingContext';

export type DutyRequestInput = {
  duty_codes: DutyCode[];
  /** HOMEROOM 을 신청할 때만 필요하다 (1~6) */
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

export const GRADE_RANGE = { min: 1, max: 6 } as const;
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
 * `withContact` 면 위기 연락처(PUT /api/me/crisis-contact)도 저장을 시도한다. 서버는 직무가 승인된
 * 담당자만 받으므로 막 신청한 직후에는 FORBIDDEN 이 오고, 그때는 승인 후 다시 등록하도록 안내한다.
 * EXPO_PUBLIC_API_URL 이 없으면 서버 호출 없이 시연 모드로 넘어간다.
 */
export function useSubmitDutyRequest({ withContact = false } = {}) {
  const { dutyCodes, submittedCodes, grade, classNo, markSubmitted, phone, extension, setContactSaved } =
    useOnboarding();

  const trySaveContact = async () => {
    if (!withContact) return;
    try {
      const r = await saveCrisisContact(phone.replace(/\D/g, ''), extension || null);
      setContactSaved(r.registered);
    } catch {
      setContactSaved(false);
    }
  };
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (submitting) return;
    setError(null);

    const pending = dutyCodes.filter((c) => !submittedCodes.includes(c));
    if (pending.length === 0 || !isApiConfigured) {
      markSubmitted(pending);
      await trySaveContact();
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
      await trySaveContact();
      router.push('/onboarding/pending');
    } catch (e) {
      setError(dutyRequestErrorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  return { submit, submitting, error };
}
