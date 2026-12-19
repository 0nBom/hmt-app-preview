import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import DeviceKey, { type BiometricPrompt } from '../../../modules/device-key';
import { ApiError } from '@/lib/api/client';

import {
  appDeviceAuthenticationOptions,
  appDeviceAuthenticationVerify,
  appDeviceRegistrationOptions,
  appDeviceRegistrationVerify,
  appHandoffOptions,
  appHandoffVerify,
  deviceLoginOptions,
  deviceLoginVerify,
  fetchAppDevice,
  keyRotationOptions,
  keyRotationVerify,
  type AppDeviceChallenge,
  type AppDeviceProof,
} from './api';

/**
 * 앱 기기 키 (hmt-backend docs/device-registration.md · qr-app-login.md · device-login.md, protocol hmt-device-key-v1)
 *
 * 교사 등 일반 교직원은 이 휴대폰에만 있는 기기 키로 서명해야 업무 API 를 쓴다. 비밀키는 서버로 가지 않는다.
 * - 처음: 웹 QR로 연결한다. 지문·얼굴을 쓸 수 있으면 쓸 때마다 생체인증이 필요한 키를 만든다.
 * - 다음부터: 생체인증 키면 비밀번호 없이 서명만으로 로그인한다(device-login). 아니면 아이디·비밀번호 뒤에 서명한다.
 * - 예전에 생체인증 없는 키로 연결한 휴대폰은 아이디·비밀번호로 로그인한 직후 생체인증 키로 한 번 바꾼다(key-rotation).
 *
 * 어느 키가 지금 키인지와 로그인 아이디를 SecureStore 에 둔다. 비밀번호는 저장하지 않는다.
 * 키 이름(alias): null = 처음부터 쓰던 생체인증 없는 키, 'bio-a' · 'bio-b' = 생체인증 키 (교체할 때 번갈아 쓴다).
 */

type KeyAlias = 'bio-a' | 'bio-b' | null;

type KeyState = {
  /** 지금 서버에 등록된 키 */
  alias: KeyAlias;
  /** 서버가 이 키로 비밀번호 없는 로그인을 허용했는지 (생체인증 키로 연결하거나 교체했을 때) */
  deviceLogin: boolean;
  /** 비밀번호 없는 로그인에 쓸 아이디. 연결·로그인에 성공하면 저장한다 */
  loginId: string | null;
  /** 키 교체 응답을 못 받았을 때의 새 키. 서버에는 이 키로 바뀌었을 수 있어 둘 다 지우지 않는다 */
  pendingAlias?: KeyAlias;
  /** 앱 잠금: 한 번 로그인한 휴대폰은 남은 세션으로 들어갈 때도 지문·얼굴부터 확인한다 */
  appLock?: boolean;
};

const STATE_KEY = 'hmt.device-key.state.v1';
const EMPTY: KeyState = { alias: null, deviceLogin: false, loginId: null };

const PROMPT_LOGIN: BiometricPrompt = { title: '학맞통 로그인', subtitle: '지문이나 얼굴로 확인해요', cancel: '아이디로 로그인' };
const PROMPT_CONNECT: BiometricPrompt = { title: '이 휴대폰 연결', subtitle: '다음부터 지문이나 얼굴로 로그인해요', cancel: '취소' };
const PROMPT_UNLOCK: BiometricPrompt = { title: '학맞통 잠금 해제', subtitle: '지문이나 얼굴로 확인해요', cancel: '아이디로 로그인' };
const PROMPT_CONFIRM: BiometricPrompt = { title: '등록된 휴대폰 확인', cancel: '취소' };

const platform = () => (Platform.OS === 'ios' ? 'IOS' : 'ANDROID');

function requireModule() {
  if (!DeviceKey || Platform.OS === 'web') throw new ApiError('DEVICE_KEY_UNAVAILABLE', 0);
  return DeviceKey;
}

async function readState(): Promise<KeyState> {
  if (Platform.OS === 'web') return EMPTY;
  try {
    const raw = await SecureStore.getItemAsync(STATE_KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Partial<KeyState>) } : EMPTY;
  } catch {
    return EMPTY;
  }
}

async function writeState(patch: Partial<KeyState>): Promise<KeyState> {
  const next = { ...(await readState()), ...patch };
  if (Platform.OS !== 'web') await SecureStore.setItemAsync(STATE_KEY, JSON.stringify(next));
  return next;
}

const otherAlias = (alias: KeyAlias): Exclude<KeyAlias, null> => (alias === 'bio-a' ? 'bio-b' : 'bio-a');

/** 64자리 hex → 32바이트 → 표준 Base64 (hex 문자열 자체를 서명하지 않는다) */
function hexToBase64(hex: string): string {
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new ApiError('INVALID_DEVICE_CHALLENGE', 0);
  let bin = '';
  for (let i = 0; i < hex.length; i += 2) bin += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
  return btoa(bin);
}

/** 네이티브 키 오류를 화면 문구가 있는 코드로 바꾼다 */
const NATIVE_ERRORS: Record<string, string> = {
  ERR_DEVICE_KEY_CANCELLED: 'BIOMETRIC_CANCELLED',
  ERR_DEVICE_KEY_LOCKOUT: 'BIOMETRIC_LOCKOUT',
  ERR_DEVICE_KEY_KEY_INVALIDATED: 'BIOMETRIC_KEY_INVALIDATED',
  ERR_DEVICE_KEY_BIOMETRIC_UNAVAILABLE: 'BIOMETRIC_UNAVAILABLE',
  ERR_DEVICE_KEY_BIOMETRIC_FAILED: 'BIOMETRIC_FAILED',
  ERR_DEVICE_KEY_KEY_NOT_FOUND: 'DEVICE_KEY_MISSING',
};

async function sign(alias: KeyAlias, hex: string, prompt: BiometricPrompt): Promise<string> {
  try {
    return await requireModule().signAsync(hexToBase64(hex), alias, prompt);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code && NATIVE_ERRORS[code]) throw new ApiError(NATIVE_ERRORS[code], 0);
    throw e;
  }
}

function check(challenge: AppDeviceChallenge, purpose: AppDeviceChallenge['purpose']) {
  if (challenge.protocol !== 'hmt-device-key-v1' || challenge.purpose !== purpose) {
    throw new ApiError('INVALID_DEVICE_CHALLENGE', 0);
  }
}

async function prove(
  challenge: AppDeviceChallenge,
  purpose: AppDeviceChallenge['purpose'],
  alias: KeyAlias,
  prompt: BiometricPrompt,
): Promise<AppDeviceProof> {
  check(challenge, purpose);
  const signature = await sign(alias, challenge.binding_hash, prompt);
  return { challenge_id: challenge.challenge_id, challenge: challenge.challenge, signature };
}

async function keyExists(alias: KeyAlias): Promise<boolean> {
  if (!DeviceKey || Platform.OS === 'web') return false;
  try {
    return (await DeviceKey.getPublicKeyAsync(alias)) != null;
  } catch {
    return false;
  }
}

/** 지문·얼굴로 서명할 수 있는 휴대폰인지 */
async function biometricAvailable(): Promise<boolean> {
  if (!DeviceKey || Platform.OS === 'web') return false;
  try {
    return (await DeviceKey.biometricStatusAsync()) === 'AVAILABLE';
  } catch {
    return false;
  }
}

/** 지금 키 말고 남아 있는 키를 지운다 */
async function deleteOtherKeys(keep: KeyAlias) {
  const module = requireModule();
  for (const alias of [null, 'bio-a', 'bio-b'] as KeyAlias[]) {
    if (alias !== keep) await module.deleteKeyAsync(alias).catch(() => {});
  }
}

/** 새 키를 만든다. 지문·얼굴을 쓸 수 있으면 생체인증 키로 만든다. */
async function createKey(current: KeyAlias): Promise<{ alias: KeyAlias; publicKey: string; biometric: boolean }> {
  const module = requireModule();
  if (await biometricAvailable()) {
    const alias = otherAlias(current);
    return { alias, publicKey: await module.createKeyAsync(alias, true), biometric: true };
  }
  return { alias: null, publicKey: await module.createKeyAsync(null, false), biometric: false };
}

// ---- 이 휴대폰 상태 ----

/** 이 휴대폰에 기기 키가 있는지(한 번이라도 QR로 연결했는지). 모듈이 없거나 읽지 못하면 false */
export async function hasDeviceKey(): Promise<boolean> {
  return keyExists((await readState()).alias);
}

/** 비밀번호 없이 지문·얼굴로 로그인할 수 있으면 그 아이디. 아니면 null */
export async function deviceLoginId(): Promise<string | null> {
  const s = await readState();
  if (!s.loginId) return null;
  if (s.deviceLogin && (await keyExists(s.alias))) return s.loginId;
  if (s.pendingAlias && (await keyExists(s.pendingAlias))) return s.loginId;
  return null;
}

/** 마지막으로 로그인한 아이디 (아이디 입력칸을 미리 채울 때) */
export async function savedLoginId(): Promise<string | null> {
  return (await readState()).loginId;
}

/** 로그인에 성공한 아이디를 기억한다 (다음 지문·얼굴 로그인용) */
export async function rememberLoginId(loginId: string): Promise<void> {
  if (Platform.OS === 'web' || !loginId) return;
  await writeState({ loginId: loginId.trim().toLowerCase() });
}

/**
 * 지문·얼굴 로그인을 쓰려면 키를 바꿔야 하는지: 생체인증 없는 예전 키로 연결됐거나,
 * 서버가 기기 로그인을 몰라 생체인증 키인데도 꺼진 채로 연결된 휴대폰
 */
export async function canUpgradeToBiometric(): Promise<boolean> {
  const s = await readState();
  if (s.deviceLogin || s.pendingAlias) return false;
  return (await keyExists(s.alias)) && (await biometricAvailable());
}

// ---- 앱 잠금 (토스처럼 앱을 열 때마다 지문·얼굴) ----

/**
 * 로그인을 마치면 부른다. 지문·얼굴을 쓸 수 있는 휴대폰이면 앱 잠금을 켠다.
 * 서버의 비밀번호 없는 로그인(device-login)을 못 쓰는 계정·서버여도 이 휴대폰에서 지문·얼굴로 잠금을 푼다.
 */
export async function enableAppLock(): Promise<void> {
  if (Platform.OS === 'web' || (await readState()).appLock) return;
  if (await biometricAvailable()) await writeState({ appLock: true });
}

/** 앱 잠금을 켰는지. 켠 뒤에 지문·얼굴을 지웠어도 true 라서, 풀 때 실패해 아이디·비밀번호로 간다. */
export async function appLockEnabled(): Promise<boolean> {
  return Platform.OS !== 'web' && !!(await readState()).appLock;
}

/** 지문·얼굴로 앱 잠금을 푼다. 실패하면 BIOMETRIC_* 오류 */
export async function unlockApp(): Promise<void> {
  try {
    await requireModule().authenticateAsync(PROMPT_UNLOCK);
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code && NATIVE_ERRORS[code]) throw new ApiError(NATIVE_ERRORS[code], 0);
    throw new ApiError('BIOMETRIC_FAILED', 0);
  }
}

// ---- 아이디·비밀번호 로그인의 기기 단계 ----

/** next=REGISTER_APP_DEVICE: 이 기기에 새 키를 만들고 등록한다. 성공하면 세션이 ACTIVE 가 된다. */
export async function registerAppDevice(): Promise<void> {
  const module = requireModule();
  // 서버에 등록된 키가 없다는 뜻이니(관리자 초기화 뒤 포함) 남아 있던 키는 버리고 새로 만든다.
  // 이 경로는 생체인증 키를 서버에 알리지 못해(device_login_enabled 없음) 생체인증 없는 키로 만든다.
  const publicKey = await module.createKeyAsync(null, false);
  const challenge = await appDeviceRegistrationOptions(platform(), publicKey);
  await appDeviceRegistrationVerify(await prove(challenge, 'REGISTER', null, PROMPT_CONFIRM));
  await writeState({ alias: null, deviceLogin: false, pendingAlias: null });
  await deleteOtherKeys(null);
}

/** next=VERIFY_APP_DEVICE: 등록해 둔 키로 서명해 세션을 활성화한다. 생체인증 키면 지문·얼굴을 확인한다. */
export async function verifyAppDevice(): Promise<void> {
  const { alias } = await readState();
  if (!(await keyExists(alias))) throw new ApiError('DEVICE_KEY_MISSING', 0);
  const challenge = await appDeviceAuthenticationOptions();
  await appDeviceAuthenticationVerify(await prove(challenge, 'AUTHENTICATE', alias, PROMPT_CONFIRM));
}

// ---- 웹 QR 연결 ----

/**
 * 웹 QR의 일회용 코드로 이 기기를 연결하고 앱 세션을 받는다 (hmt-backend docs/qr-app-login.md).
 * 키가 이미 있으면 그 키를 쓴다(서버에 이 휴대폰이 그 키로 등록돼 있을 수 있어서. 다른 키면 서버가 409).
 * 처음이면 새 키를 만들고, 지문·얼굴을 쓸 수 있으면 생체인증 키로 만들어 비밀번호 없는 로그인을 켠다.
 * bootstrap 쿠키·CSRF·Origin 은 client.ts 가 붙인다.
 */
export async function connectWithHandoff(code: string): Promise<void> {
  const module = requireModule();
  const state = await readState();

  /** 연결하고, 서버가 비밀번호 없는 로그인을 켰는지 돌려준다 */
  const bind = async (alias: KeyAlias, publicKey: string, biometric: boolean): Promise<boolean> => {
    let enabled = biometric;
    let options;
    try {
      options = await appHandoffOptions(code, platform(), publicKey, biometric);
    } catch (e) {
      // device_login_enabled 를 모르는 서버(기기 로그인 배포 전)는 모르는 필드를 422 로 거절한다.
      // 코드는 아직 쓰이지 않았으니 필드 없이 다시 연결하고, 비밀번호 없는 로그인은 끈 채로 둔다.
      if (!(biometric && e instanceof ApiError && e.status === 422)) throw e;
      enabled = false;
      options = await appHandoffOptions(code, platform(), publicKey, false);
    }
    await appHandoffVerify(code, await sign(alias, options.binding_hash, PROMPT_CONNECT));
    return enabled;
  };
  // 새로 만든 키로 연결한다. 실패하면 만든 키를 지워 이전 상태를 그대로 둔다.
  const bindFresh = async () => {
    const fresh = await createKey(state.alias);
    let enabled: boolean;
    try {
      enabled = await bind(fresh.alias, fresh.publicKey, fresh.biometric);
    } catch (e) {
      if (fresh.alias !== state.alias) await module.deleteKeyAsync(fresh.alias).catch(() => {});
      throw e;
    }
    await writeState({ alias: fresh.alias, deviceLogin: enabled, pendingAlias: null });
    await deleteOtherKeys(fresh.alias);
  };

  const existing = await module.getPublicKeyAsync(state.alias).catch(() => null);
  if (!existing) return bindFresh();
  try {
    await bind(state.alias, existing, state.deviceLogin);
  } catch (e) {
    // options 를 통과했다면 이 계정에는 지금 등록된 기기가 없다. 그런데도 verify 가 409 면
    // 이 키가 이미 다른 등록에 쓰인 것이다. 서버는 키 지문(key_fingerprint)을 해제된 등록까지 포함해
    // 겹치지 않게 막으므로, 기기 초기화 뒤 같은 폰으로 다시 연결하거나 한 폰에서 다른 계정을 연결하면 생긴다.
    // 새 키를 만들어 같은 QR로 한 번만 다시 묶는다. 이 폰에 연결돼 있던 다른 계정은 다시 연결해야 한다.
    if (!(e instanceof ApiError && e.code === 'APP_DEVICE_ALREADY_REGISTERED')) throw e;
    await bindFresh();
  }
}

// ---- 지문·얼굴 로그인 (비밀번호 없음) ----

/**
 * 저장한 아이디로 로그인 챌린지를 받아 생체인증 키로 서명한다 (POST /api/auth/device-login/*).
 * 성공하면 세션이 READY 다. 사용자가 취소하면 BIOMETRIC_CANCELLED.
 * 키 교체 응답을 못 받았던 휴대폰이면 새 키로 먼저 해 보고, 되면 그 키를 지금 키로 삼는다.
 */
export async function loginWithDeviceKey(): Promise<void> {
  const s = await readState();
  if (!s.loginId) throw new ApiError('DEVICE_LOGIN_FAILED', 0);
  const alias = s.pendingAlias && (await keyExists(s.pendingAlias)) ? s.pendingAlias : s.alias;
  try {
    const challenge = await deviceLoginOptions(s.loginId, platform());
    await deviceLoginVerify(await prove(challenge, 'LOGIN', alias, PROMPT_LOGIN));
  } catch (e) {
    if (alias !== s.alias && e instanceof ApiError && e.code === 'INVALID_DEVICE_CHALLENGE') {
      // 교체가 서버에 반영되지 않았다. 새 키를 버리고 예전 키(비밀번호 로그인)로 돌아간다.
      await writeState({ pendingAlias: null });
      await requireModule().deleteKeyAsync(alias).catch(() => {});
      throw new ApiError('DEVICE_LOGIN_FAILED', 0);
    }
    if (e instanceof ApiError && e.code === 'BIOMETRIC_KEY_INVALIDATED') {
      // 지문·얼굴이 바뀌어 키를 영영 못 쓴다. 다시 묻지 않게 끄고, 관리자 초기화 뒤 QR로 다시 연결해야 한다.
      await writeState({ deviceLogin: false, pendingAlias: null });
    }
    throw e;
  }
  if (alias !== s.alias) {
    // 교체가 서버에 반영돼 있었다. 새 키를 지금 키로 삼고 예전 키를 지운다.
    await writeState({ alias, deviceLogin: true, pendingAlias: null });
    await deleteOtherKeys(alias);
  }
}

/**
 * 예전 키 → 생체인증 키 교체 (POST /api/devices/app/key-rotation/*). 앱 로그인 뒤 120초 안에 한다.
 * 새 키를 임시 이름으로 만들고, 기존 키와 새 키로 같은 binding_hash 에 각각 서명한다.
 * 성공하면 서버의 기기 정보로 새 키가 켜졌는지 확인한 다음 예전 키를 지운다.
 * 응답을 못 받으면 두 키를 모두 남겨 두고, 다음 지문·얼굴 로그인에서 새 키로 먼저 확인한다.
 */
export async function upgradeToBiometricKey(): Promise<void> {
  const module = requireModule();
  const s = await readState();
  const next = otherAlias(s.alias);
  const newPublicKey = await module.createKeyAsync(next, true);
  let sent = false;
  try {
    const challenge = await keyRotationOptions(newPublicKey);
    check(challenge, 'ROTATE');
    const oldSignature = await sign(s.alias, challenge.binding_hash, PROMPT_CONFIRM);
    const newSignature = await sign(next, challenge.binding_hash, PROMPT_CONNECT);
    sent = true;
    await keyRotationVerify({
      challenge_id: challenge.challenge_id,
      challenge: challenge.challenge,
      old_signature: oldSignature,
      new_signature: newSignature,
    });
  } catch (e) {
    const lost = sent && e instanceof ApiError && (e.code === 'NETWORK_ERROR' || e.code === 'TIMEOUT');
    if (lost) await writeState({ pendingAlias: next });
    else await module.deleteKeyAsync(next).catch(() => {});
    throw e;
  }
  await writeState({ alias: next, deviceLogin: true, pendingAlias: null });
  // 서버가 새 키를 쓰는지 확인한 뒤에 예전 키를 지운다. 확인이 안 되면 예전 키는 남겨 둔다.
  const { device } = await fetchAppDevice().catch(() => ({ device: null }));
  if (device?.device_login_enabled) await module.deleteKeyAsync(s.alias).catch(() => {});
}
