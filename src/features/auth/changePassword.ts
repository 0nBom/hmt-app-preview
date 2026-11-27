import { ApiError, isApiConfigured, markSignedOut } from '@/lib/api/client';
import { authErrorMessage, passwordChangeOptions, securityActionVerify } from './api';
import { getPasskeyAssertion } from './passkey';

/**
 * 비밀번호 바꾸기: 지금·새 비밀번호를 보내 재인증 옵션을 받고 → 패스키로 서명 → 실행.
 * 성공하면 서버가 모든 세션을 끝내므로(SIGNED_OUT) 호출한 쪽에서 로그인 화면으로 보낸다.
 * 시연 모드(서버 없음)에서는 바로 성공한다.
 */
export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  if (!isApiConfigured) return;
  const { ceremony_id, publicKey } = await passwordChangeOptions(currentPassword, newPassword);
  const credential = await getPasskeyAssertion(publicKey);
  await securityActionVerify(ceremony_id, credential);
  // 서버가 모든 세션을 끝냈다(SIGNED_OUT)
  markSignedOut();
}

const MESSAGES: Record<string, string> = {
  // 민감 작업 옵션에서 INVALID_LOGIN 은 "지금 비밀번호가 틀림" 뜻이다
  INVALID_LOGIN: '지금 비밀번호가 맞지 않아요.',
  PASSWORD_POLICY: '새 비밀번호는 15자 이상으로 정해주세요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 비밀번호를 바꿀 수 있어요.',
  SESSION_CHANGED: '로그인 상태가 바뀌었어요. 다시 로그인한 뒤 바꿔주세요.',
};

export function changePasswordErrorMessage(e: unknown): string {
  const code = e instanceof ApiError ? e.code : '';
  return MESSAGES[code] ?? authErrorMessage(e, '비밀번호를 바꾸지 못했어요. 다시 시도해주세요.');
}
