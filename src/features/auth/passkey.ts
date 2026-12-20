/**
 * 패스키 로그인 (교육청 관리자). 기준: hmt-backend hmt/api/routers/auth.py, docs/observation-update.md
 *
 * 교육청 관리자는 앱 기기(QR) 등록 대상이 아니다. 아이디·비밀번호 다음에 서버가 next=PASSKEY 를 주면
 * 휴대폰에 저장된 패스키(웹에서 계정을 켤 때 만든 것)로 확인한다.
 *   1. POST /api/auth/passkey/options   → { ceremony_id, publicKey }
 *   2. 휴대폰 패스키 창(네이티브)        → credential (WebAuthn JSON, base64url)
 *   3. POST /api/auth/passkey/verify    → 세션 ACTIVE, next=READY
 *
 * 일반 교직원도 서버가 PASSKEY 를 줄 수 있지만(웹에서 만든 패스키가 있고 이 휴대폰이 아직 연결되지 않음)
 * 그때는 기존처럼 웹 QR로 이 휴대폰을 연결한다. 패스키로 확인해도 서버가 앱 기기 확인을 다시 요구한다.
 */
import { Platform } from 'react-native';

import { ApiError, apiPost } from '@/lib/api/client';
import { Passkey } from '../../../modules/device-key';

type PasskeyOptions = { ceremony_id: string; publicKey: Record<string, unknown> };

/** 이 앱 빌드·기기에서 패스키 창을 띄울 수 있는지 (웹 미리보기·Expo Go·예전 개발 빌드는 false) */
export async function passkeyAvailable(): Promise<boolean> {
  if (Platform.OS === 'web' || !Passkey) return false;
  return Passkey.isAvailableAsync().catch(() => false);
}

/** 네이티브 오류(ERR_PASSKEY_*)를 화면 오류 코드로 바꾼다 */
function passkeyError(e: unknown): ApiError {
  if (e instanceof ApiError) return e;
  const code = (e as { code?: string } | null)?.code ?? '';
  const name = code.startsWith('ERR_PASSKEY_') ? code.slice('ERR_PASSKEY_'.length) : 'FAILED';
  return new ApiError(`PASSKEY_${name}`, 0);
}

/**
 * 비밀번호 로그인(PRIMARY_VERIFIED) 뒤 패스키로 세션을 켠다. 끝나면 GET /api/auth/session 으로 다음 단계를 본다.
 * 다른 기기에 로그인돼 있으면 서버가 409 TRANSFER_CONFIRMATION_REQUIRED 를 준다. 화면에서 물어본 뒤
 * approveTransfer 로 다시 부르면 그 로그인을 끝내고 이 휴대폰으로 옮긴다.
 */
export async function signInWithPasskey(approveTransfer = false): Promise<void> {
  if (!(await passkeyAvailable())) throw new ApiError('PASSKEY_UNAVAILABLE', 0);
  const options = await apiPost<PasskeyOptions>('/api/auth/passkey/options', {
    approve_transfer: approveTransfer,
  });
  let credentialJson: string;
  try {
    credentialJson = await Passkey!.getAsync(JSON.stringify(options.publicKey));
  } catch (e) {
    throw passkeyError(e);
  }
  await apiPost('/api/auth/passkey/verify', {
    ceremony_id: options.ceremony_id,
    credential: JSON.parse(credentialJson) as Record<string, unknown>,
  });
}
