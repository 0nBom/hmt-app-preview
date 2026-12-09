import { Platform } from 'react-native';

import DeviceKey from '../../../modules/device-key';
import { ApiError } from '@/lib/api/client';

import {
  appDeviceAuthenticationOptions,
  appDeviceAuthenticationVerify,
  appDeviceRegistrationOptions,
  appDeviceRegistrationVerify,
  appHandoffOptions,
  appHandoffVerify,
  type AppDeviceChallenge,
  type AppDeviceProof,
} from './api';

/**
 * 앱 기기 키 (hmt-backend docs/device-registration.md, protocol hmt-device-key-v1)
 *
 * 교사 등 일반 교직원은 아이디·비밀번호 뒤에 기기 키 확인을 거쳐야 업무 API 를 쓴다.
 * - 처음(next=REGISTER_APP_DEVICE): 키를 만들고 공개키를 등록한 뒤 서명한다.
 * - 다음부터(next=VERIFY_APP_DEVICE): 같은 키로 서명만 한다. 로그인마다 새 키를 만들지 않는다.
 * 키는 Secure Enclave / AndroidKeyStore 에만 있고, 비밀키는 서버로 가지 않는다.
 */

function requireModule() {
  if (!DeviceKey || Platform.OS === 'web') throw new ApiError('DEVICE_KEY_UNAVAILABLE', 0);
  return DeviceKey;
}

/** 64자리 hex → 32바이트 → 표준 Base64 (hex 문자열 자체를 서명하지 않는다) */
function hexToBase64(hex: string): string {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new ApiError('INVALID_DEVICE_CHALLENGE', 0);
  let bin = '';
  for (let i = 0; i < hex.length; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return btoa(bin);
}

async function prove(
  challenge: AppDeviceChallenge,
  purpose: AppDeviceChallenge['purpose'],
): Promise<AppDeviceProof> {
  if (challenge.protocol !== 'hmt-device-key-v1' || challenge.purpose !== purpose) {
    throw new ApiError('INVALID_DEVICE_CHALLENGE', 0);
  }
  const signature = await requireModule().signAsync(hexToBase64(challenge.binding_hash));
  return { challenge_id: challenge.challenge_id, challenge: challenge.challenge, signature };
}

/** 이 휴대폰에 기기 키가 있는지(한 번이라도 QR로 연결했는지). 모듈이 없거나 읽지 못하면 false */
export async function hasDeviceKey(): Promise<boolean> {
  if (!DeviceKey || Platform.OS === 'web') return false;
  try {
    return (await DeviceKey.getPublicKeyAsync()) != null;
  } catch {
    return false;
  }
}

/** next=REGISTER_APP_DEVICE: 이 기기에 새 키를 만들고 등록한다. 성공하면 세션이 ACTIVE 가 된다. */
export async function registerAppDevice(): Promise<void> {
  const module = requireModule();
  // 서버에 등록된 키가 없다는 뜻이니(관리자 초기화 뒤 포함) 남아 있던 키는 버리고 새로 만든다
  const publicKey = await module.createKeyAsync();
  const platform = Platform.OS === 'ios' ? 'IOS' : 'ANDROID';
  const challenge = await appDeviceRegistrationOptions(platform, publicKey);
  await appDeviceRegistrationVerify(await prove(challenge, 'REGISTER'));
}

/** next=VERIFY_APP_DEVICE: 등록해 둔 키로 서명해 세션을 활성화한다. */
export async function verifyAppDevice(): Promise<void> {
  const module = requireModule();
  if (!(await module.getPublicKeyAsync())) throw new ApiError('DEVICE_KEY_MISSING', 0);
  const challenge = await appDeviceAuthenticationOptions();
  await appDeviceAuthenticationVerify(await prove(challenge, 'AUTHENTICATE'));
}

/**
 * 웹 QR의 일회용 코드로 이 기기를 연결하고 앱 세션을 받는다 (hmt-backend docs/qr-app-login.md).
 * 키는 처음 한 번만 만들고, 다시 연결할 때는 보관한 같은 키를 쓴다(다른 키면 서버가 409).
 * bootstrap 쿠키·CSRF·Origin 은 client.ts 가 붙인다.
 */
export async function connectWithHandoff(code: string): Promise<void> {
  const module = requireModule();
  const platform = Platform.OS === 'ios' ? 'IOS' : 'ANDROID';
  const publicKey = (await module.getPublicKeyAsync()) ?? (await module.createKeyAsync());
  const { binding_hash } = await appHandoffOptions(code, platform, publicKey);
  try {
    await appHandoffVerify(code, await module.signAsync(hexToBase64(binding_hash)));
  } catch (e) {
    // options 를 통과했다면 이 계정에는 지금 등록된 기기가 없다. 그런데도 verify 가 409 면
    // 이 키가 이미 다른 등록에 쓰인 것이다. 서버는 키 지문(key_fingerprint)을 해제된 등록까지 포함해
    // 겹치지 않게 막으므로, 기기 초기화 뒤 같은 폰으로 다시 연결하거나 한 폰에서 다른 계정을 연결하면 생긴다.
    // 새 키를 만들어 같은 QR로 한 번만 다시 묶는다. 이 폰에 연결돼 있던 다른 계정은 다시 연결해야 한다.
    if (!(e instanceof ApiError && e.code === 'APP_DEVICE_ALREADY_REGISTERED')) throw e;
    const fresh = await module.createKeyAsync();
    const retry = await appHandoffOptions(code, platform, fresh);
    await appHandoffVerify(code, await module.signAsync(hexToBase64(retry.binding_hash)));
  }
}
