import { Platform } from 'react-native';

import { ApiError } from '@/lib/api/client';
import type {
  AssertionCredential,
  AssertionOptions,
  RegistrationCredential,
  RegistrationOptions,
} from './api';

/**
 * 패스키(WebAuthn) 호출.
 *
 * 지금은 웹 미리보기(브라우저 navigator.credentials)에서만 동작한다.
 * iOS·Android 앱에서 쓰려면 네이티브 패스키 모듈과 개발 빌드, 그리고 서버 rpId 도메인의
 * associated domains(iOS) / assetlinks(Android) 설정이 필요하다. 그 전에는 PASSKEY_UNSUPPORTED 를 던진다.
 */
export const isPasskeySupported =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  typeof window.PublicKeyCredential === 'function' &&
  !!navigator.credentials;

export async function getPasskeyAssertion(
  options: AssertionOptions['publicKey'],
): Promise<AssertionCredential> {
  if (!isPasskeySupported) throw new ApiError('PASSKEY_UNSUPPORTED', 0);
  const cred = (await call(() =>
    navigator.credentials.get({
      publicKey: {
        challenge: fromB64url(options.challenge),
        timeout: options.timeout,
        rpId: options.rpId,
        userVerification: options.userVerification,
        allowCredentials: options.allowCredentials?.map((c) => ({
          type: c.type,
          id: fromB64url(c.id),
          transports: c.transports as AuthenticatorTransport[] | undefined,
        })),
      },
    }),
  )) as PublicKeyCredential;
  const res = cred.response as AuthenticatorAssertionResponse;
  return {
    id: cred.id,
    rawId: toB64url(cred.rawId),
    type: 'public-key',
    response: {
      clientDataJSON: toB64url(res.clientDataJSON),
      authenticatorData: toB64url(res.authenticatorData),
      signature: toB64url(res.signature),
      userHandle: res.userHandle ? toB64url(res.userHandle) : null,
    },
  };
}

export async function createPasskey(
  options: RegistrationOptions['publicKey'],
): Promise<RegistrationCredential> {
  if (!isPasskeySupported) throw new ApiError('PASSKEY_UNSUPPORTED', 0);
  const cred = (await call(() =>
    navigator.credentials.create({
      publicKey: {
        rp: options.rp,
        user: { ...options.user, id: fromB64url(options.user.id) },
        challenge: fromB64url(options.challenge),
        pubKeyCredParams: options.pubKeyCredParams,
        timeout: options.timeout,
        excludeCredentials: options.excludeCredentials?.map((c) => ({
          type: c.type,
          id: fromB64url(c.id),
          transports: c.transports as AuthenticatorTransport[] | undefined,
        })),
        authenticatorSelection: options.authenticatorSelection,
        attestation: options.attestation,
      },
    }),
  )) as PublicKeyCredential;
  const res = cred.response as AuthenticatorAttestationResponse;
  return {
    id: cred.id,
    rawId: toB64url(cred.rawId),
    type: 'public-key',
    response: {
      clientDataJSON: toB64url(res.clientDataJSON),
      attestationObject: toB64url(res.attestationObject),
    },
  };
}

async function call(fn: () => Promise<Credential | null>): Promise<Credential> {
  try {
    const cred = await fn();
    if (!cred) throw new ApiError('PASSKEY_CANCELLED', 0);
    return cred;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    // 사용자가 취소하거나 시간이 지나면 NotAllowedError
    throw new ApiError('PASSKEY_CANCELLED', 0);
  }
}

function fromB64url(s: string): ArrayBuffer {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

function toB64url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
