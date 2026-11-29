import { requireOptionalNativeModule } from 'expo';

import { ApiError } from '@/lib/api/client';
import type {
  AssertionCredential,
  AssertionOptions,
  RegistrationCredential,
  RegistrationOptions,
} from './api';

/**
 * 패스키(WebAuthn) 호출 — iOS·Android 앱용. 웹은 passkey.ts 를 쓴다(Metro 가 플랫폼별로 고른다).
 *
 * iOS 는 AuthenticationServices, Android 는 Credential Manager 를 react-native-passkeys 로 부른다.
 * 서버 옵션과 응답이 이미 base64url JSON 이라 그대로 넘기고 그대로 돌려준다.
 *
 * 동작하려면:
 * - 개발 빌드(Expo Go 에는 이 네이티브 모듈이 없다 → 이때는 PASSKEY_UNSUPPORTED)
 * - 서버 rpId 도메인에 iOS apple-app-site-association / Android assetlinks.json (app.config.ts 참고)
 * - Android 는 서버가 origin `android:apk-key-hash:…` 도 받아줘야 한다
 */
type PasskeysLib = typeof import('react-native-passkeys');

// Expo Go 등 모듈이 없는 빌드에서 import 하는 순간 죽지 않도록 있을 때만 불러온다
const lib: PasskeysLib | null = requireOptionalNativeModule('ReactNativePasskeys')
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('react-native-passkeys') as PasskeysLib)
  : null;

export const isPasskeySupported = (() => {
  try {
    return !!lib?.isSupported();
  } catch {
    return false;
  }
})();

export async function getPasskeyAssertion(
  options: AssertionOptions['publicKey'],
): Promise<AssertionCredential> {
  if (!lib || !isPasskeySupported) throw new ApiError('PASSKEY_UNSUPPORTED', 0);
  const cred = await call(() =>
    lib.get({
      challenge: options.challenge,
      timeout: options.timeout,
      rpId: options.rpId,
      userVerification: options.userVerification,
      allowCredentials: options.allowCredentials?.map((c) => ({
        type: c.type,
        id: c.id,
        transports: c.transports as AuthenticatorTransport[] | undefined,
      })),
    }),
  );
  return {
    id: cred.id,
    rawId: cred.rawId,
    type: 'public-key',
    response: {
      clientDataJSON: cred.response.clientDataJSON,
      authenticatorData: cred.response.authenticatorData,
      signature: cred.response.signature,
      userHandle: cred.response.userHandle ?? null,
    },
  };
}

export async function createPasskey(
  options: RegistrationOptions['publicKey'],
): Promise<RegistrationCredential> {
  if (!lib || !isPasskeySupported) throw new ApiError('PASSKEY_UNSUPPORTED', 0);
  const cred = await call(() =>
    lib.create({
      rp: options.rp,
      user: options.user,
      challenge: options.challenge,
      pubKeyCredParams: options.pubKeyCredParams,
      timeout: options.timeout,
      excludeCredentials: options.excludeCredentials?.map((c) => ({
        type: c.type,
        id: c.id,
        transports: c.transports as AuthenticatorTransport[] | undefined,
      })),
      authenticatorSelection: options.authenticatorSelection,
      attestation: options.attestation,
    }),
  );
  return {
    id: cred.id,
    rawId: cred.rawId,
    type: 'public-key',
    response: {
      clientDataJSON: cred.response.clientDataJSON,
      attestationObject: cred.response.attestationObject,
    },
  };
}

async function call<T>(fn: () => Promise<T | null>): Promise<T> {
  let cred: T | null;
  try {
    cred = await fn();
  } catch (e) {
    throw new ApiError(nativeErrorCode(e), 0);
  }
  if (!cred) throw new ApiError('PASSKEY_CANCELLED', 0);
  return cred;
}

/**
 * 네이티브 오류를 앱 오류 코드로 바꾼다.
 * iOS: UserCancelledException(1001) / NotConfiguredException(4004, AASA 문제) …
 * Android: 메시지가 UserCancelled / NotConfigured / NoCredentials / DomError: … 중 하나
 */
function nativeErrorCode(e: unknown): string {
  const err = e as { code?: unknown; message?: unknown; name?: unknown } | null;
  const text = [err?.code, err?.name, err?.message].filter((v) => typeof v === 'string').join(' ');
  if (/cancel/i.test(text)) return 'PASSKEY_CANCELLED';
  if (/not_?configured/i.test(text)) return 'PASSKEY_NOT_CONFIGURED';
  if (/no_?credentials?/i.test(text)) return 'PASSKEY_NO_CREDENTIAL';
  if (/not_?supported/i.test(text)) return 'PASSKEY_UNSUPPORTED';
  return 'PASSKEY_FAILED';
}
