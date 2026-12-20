/**
 * 인증·세션·기기 API. 기준: 학맞통 클라우드.openapi.json (FastAPI 0.2.0)
 *
 * 앱은 패스키를 쓰지 않는다. 패스키는 웹 전용이고, 앱의 2차 인증은 기기 키 서명이다.
 *
 * 로그인 순서 (서버 GET /api/auth/session 의 next 가 다음 단계를 알려준다)
 *   처음 쓰는 휴대폰: 웹 "앱 연결" QR → /api/auth/app-handoffs/* (아래) → READY. 기기 등록도 함께 끝난다.
 *   그다음부터:
 *   1. GET  /api/auth/bootstrap            flow 쿠키 + CSRF 토큰 (client.ts 가 알아서 부른다)
 *   2. POST /api/auth/login                아이디·비밀번호 → PRIMARY_VERIFIED
 *   3. next = VERIFY_APP_DEVICE            등록된 기기 키로 서명해야 세션이 ACTIVE 가 된다
 *      next = REGISTER_APP_DEVICE          이 앱 기기를 등록해야 한다
 *      next = PASSKEY / REGISTER_DEVICE    이 기기가 아직 연결되지 않았다 → 웹 QR로 연결하게 한다
 *      (교육청·학교 관리자는 기기 단계 없이 READY)
 *      next = READY                        끝. 학생·관찰·위기 API 를 쓸 수 있다
 *
 * 계정은 관리자가 발급한다(앱에서 가입하지 않는다. /api/auth/signup 은 410 ADMIN_ACCOUNT_REQUIRED).
 *   개발팀 CLI → 교육청 관리자 → 학교 관리자 → 교직원
 * 처음 켜기(아이디·일회용 코드·비밀번호 + 패스키)는 웹에서 한다.
 * 관리자가 발급한 임시 비밀번호로 로그인하면 서버가 세션 없이 403 PASSWORD_CHANGE_REQUIRED 를 준다.
 * 앱에서 새 비밀번호를 정하고(POST /api/auth/temporary-password/change) 그 비밀번호로 다시 로그인한다.
 * 교육청 관리자는 기기 등록 대상이 아니라 비밀번호 뒤 패스키(next=PASSKEY)로 확인한다(passkey.ts).
 */
import type { DutyCode } from '@/constants/duties';
import { apiGet, apiPost, ApiError, markSignedOut, onSessionReset } from '@/lib/api/client';

export type SessionState = 'PRIMARY_VERIFIED' | 'ACTIVE' | 'REAUTH_REQUIRED';
export type SessionNext =
  'PASSKEY' | 'REGISTER_DEVICE' | 'REGISTER_APP_DEVICE' | 'VERIFY_APP_DEVICE' | 'READY';

export type Session = { state: SessionState; login_id: string; next: SessionNext };

/**
 * GET /api/me (hmt-backend docs/current-user.md)
 * duty_codes: 지금 승인돼 있고 만료되지 않은 내 직무(코드순). 겸직이면 여러 개다.
 * grade·class_no: 유효한 HOMEROOM 배정의 학년·반. 담임이 아니거나 값이 없으면 null.
 * 권한 판단은 각 API 가 다시 한다. 앱은 화면 구성에만 쓴다.
 */
export type Me = {
  id: string;
  login_id: string;
  school_id: string;
  roles: string[];
  duty_codes: DutyCode[];
  grade: number | null;
  class_no: number | null;
};

/** 담임 반. HOMEROOM 이 유효하고 학년·반이 모두 있을 때만 있다. */
export function homeroomOf(me: Me | null): { grade: number; classNo: number } | null {
  if (!me || !me.duty_codes.includes('HOMEROOM') || !me.grade || !me.class_no) return null;
  return { grade: me.grade, classNo: me.class_no };
}

export type AppPlatform = 'IOS' | 'ANDROID';

export type AppDevice = {
  id: string;
  platform: AppPlatform;
  verified_at: string;
  /** 비밀번호 없이 기기 서명만으로 로그인할 수 있게 서버가 허용했는지 (생체인증 키로 연결·교체한 기기) */
  device_login_enabled?: boolean;
};

/**
 * 기기 키 챌린지 (protocol hmt-device-key-v1). binding_hash(64자리 hex)를 디코딩한 32바이트를
 * 기기 키로 ECDSA SHA-256 서명한다. 120초 안에 한 번만 쓸 수 있다.
 */
export type AppDeviceChallenge = {
  challenge_id: string;
  challenge: string;
  binding_hash: string;
  expires_in: number;
  protocol: 'hmt-device-key-v1';
  purpose: 'REGISTER' | 'AUTHENTICATE' | 'LOGIN' | 'ROTATE';
};

export type AppDeviceProof = { challenge_id: string; challenge: string; signature: string };

// ---- 지금 로그인한 계정 ID (기기에 계정별 값을 나눠 둘 때 쓴다) ----

let userIdCache: Promise<string> | null = null;
onSessionReset(() => {
  userIdCache = null;
});

export function currentUserId(): Promise<string> {
  if (!userIdCache) {
    const p = fetchMe().then((m) => m.id);
    userIdCache = p;
    p.catch(() => {
      if (userIdCache === p) userIdCache = null;
    });
  }
  return userIdCache;
}

// ---- 로그인 ----

/** POST /api/auth/login — 아이디는 서버가 소문자로 맞춘다. */
export function login(loginId: string, password: string): Promise<{ state: 'PRIMARY_VERIFIED' }> {
  return apiPost('/api/auth/login', { login_id: loginId.trim(), password });
}

/** 비밀번호 최소 길이 (서버 PASSWORD_MIN_LENGTH) */
export const PASSWORD_MIN_LENGTH = 10;

/**
 * POST /api/auth/temporary-password/change — 임시 비밀번호를 쓰고 새 비밀번호를 정한다(204).
 * 세션은 생기지 않으니 새 비밀번호로 다시 로그인해야 한다.
 * 임시 비밀번호가 틀리거나 만료됐으면 INVALID_LOGIN, 규칙에 맞지 않으면 PASSWORD_POLICY.
 */
export async function changeTemporaryPassword(
  loginId: string,
  temporaryPassword: string,
  newPassword: string,
): Promise<void> {
  await apiPost('/api/auth/temporary-password/change', {
    login_id: loginId.trim(),
    temporary_password: temporaryPassword,
    new_password: newPassword,
  });
}

/** GET /api/auth/session — 세션이 없으면 AUTHENTICATION_REQUIRED */
export function fetchSession(): Promise<Session> {
  return apiGet<Session>('/api/auth/session');
}

/** GET /api/me — ACTIVE 세션 + 등록된 앱 기기가 필요하다. 예전 서버처럼 직무 필드가 없으면 빈 값으로 둔다. */
export async function fetchMe(): Promise<Me> {
  const me = await apiGet<Partial<Me> & Pick<Me, 'id' | 'login_id' | 'school_id'>>('/api/me');
  return {
    ...me,
    roles: me.roles ?? [],
    duty_codes: me.duty_codes ?? [],
    grade: me.grade ?? null,
    class_no: me.class_no ?? null,
  };
}

export async function logout(): Promise<void> {
  try {
    await apiPost('/api/auth/logout');
  } finally {
    markSignedOut();
  }
}

export async function logoutAll(): Promise<void> {
  try {
    await apiPost('/api/auth/logout-all');
  } finally {
    markSignedOut();
  }
}

/** POST /api/auth/recovery/password — 비밀번호가 비워진 PENDING 계정의 비밀번호 설정 */
export function setRecoveryPassword(
  activationCode: string,
  password: string,
): Promise<{ state: 'PASSWORD_SET' }> {
  return apiPost('/api/auth/recovery/password', { activation_code: activationCode.trim(), password });
}

// ---- 앱 기기 (기기 키 등록·서명) ----

/** GET /api/devices/app — session_verified: 지금 세션이 기기 키 서명을 마쳤는지 */
export function fetchAppDevice(): Promise<{ device: AppDevice | null; session_verified: boolean }> {
  return apiGet('/api/devices/app');
}

/**
 * POST /api/devices/app/registration/options — next=REGISTER_APP_DEVICE 일 때.
 * public_key 는 기기 키의 P-256 SPKI DER 표준 Base64.
 */
export function appDeviceRegistrationOptions(
  platform: AppPlatform,
  publicKey: string,
): Promise<AppDeviceChallenge> {
  return apiPost('/api/devices/app/registration/options', { platform, public_key: publicKey });
}

/** POST /api/devices/app/registration/verify — 201. 공개키가 등록되고 지금 세션에도 연결된다. */
export function appDeviceRegistrationVerify(proof: AppDeviceProof): Promise<AppDevice> {
  return apiPost('/api/devices/app/registration/verify', proof);
}

/** POST /api/devices/app/authentication/options — next=VERIFY_APP_DEVICE 일 때. 공개키는 다시 보내지 않는다. */
export function appDeviceAuthenticationOptions(): Promise<AppDeviceChallenge> {
  return apiPost('/api/devices/app/authentication/options', {});
}

/** POST /api/devices/app/authentication/verify — 성공하면 세션이 ACTIVE 가 된다. */
export function appDeviceAuthenticationVerify(
  proof: AppDeviceProof,
): Promise<{ state: 'ACTIVE'; device_id: string }> {
  return apiPost('/api/devices/app/authentication/verify', proof);
}

// ---- 웹 QR로 앱 연결 (hmt-backend docs/qr-app-login.md) ----
//
// 웹에 로그인한 교사가 "앱 연결"로 띄운 QR의 일회용 코드(43자, 최대 2분)를 앱이 기기 키 서명과 바꿔
// 앱 세션을 받는다. 첫 연결이면 기기 등록도 함께 끝난다. 휴대폰에서는 아이디·비밀번호를 묻지 않는다.

/**
 * POST /api/auth/app-handoffs/options — 기기 공개키(P-256 SPKI DER 표준 Base64)를 이 연결에 묶는다.
 * binding_hash 는 64자리 hex. 이미 다른 키가 등록된 계정이면 409 APP_DEVICE_ALREADY_REGISTERED.
 */
export function appHandoffOptions(
  code: string,
  platform: AppPlatform,
  publicKey: string,
  deviceLoginEnabled = false,
): Promise<{ binding_hash: string; expires_at: string }> {
  // device_login_enabled: 쓸 때마다 생체인증이 필요한 새 키일 때만 true (hmt-backend docs/device-login.md)
  return apiPost('/api/auth/app-handoffs/options', {
    code,
    platform,
    public_key: publicKey,
    ...(deviceLoginEnabled && { device_login_enabled: true }),
  });
}

/** POST /api/auth/app-handoffs/verify — 서명이 맞으면 QR이 소비되고 앱 세션 쿠키가 생긴다. */
export function appHandoffVerify(
  code: string,
  signature: string,
): Promise<{ state: 'ACTIVE'; next: 'READY' }> {
  return apiPost('/api/auth/app-handoffs/verify', { code, signature });
}

// ---- 기기 서명 로그인과 키 교체 (hmt-backend docs/device-login.md) ----
//
// 웹 QR로 연결한 휴대폰은 생체인증 키로 서명만 해서 비밀번호 없이 로그인한다.
// 예전에 생체인증 없는 키로 연결한 휴대폰은 앱 로그인 직후(120초 안) 생체인증 키로 한 번 교체한다.

/**
 * POST /api/auth/device-login/options — 세션 없이 부른다. 계정·기기가 없어도 같은 모양의 200을 준다
 * (계정이 있는지 알 수 없게). 실패는 verify 에서 INVALID_DEVICE_CHALLENGE 로 난다.
 */
export function deviceLoginOptions(loginId: string, platform: AppPlatform): Promise<AppDeviceChallenge> {
  return apiPost('/api/auth/device-login/options', { login_id: loginId.trim(), platform });
}

/** POST /api/auth/device-login/verify — 성공하면 새 앱 세션 쿠키. 이전 모바일 세션은 끝나고 웹 세션은 그대로다. */
export function deviceLoginVerify(proof: AppDeviceProof): Promise<{ state: 'ACTIVE'; next: 'READY' }> {
  return apiPost('/api/auth/device-login/verify', proof);
}

/** POST /api/devices/app/key-rotation/options — 앱 로그인 뒤 120초 안. purpose ROTATE 챌린지 */
export function keyRotationOptions(newPublicKey: string): Promise<AppDeviceChallenge> {
  return apiPost('/api/devices/app/key-rotation/options', { new_public_key: newPublicKey });
}

/** POST /api/devices/app/key-rotation/verify — 기존 키와 새 키가 같은 binding_hash 에 각각 서명한다. */
export function keyRotationVerify(proof: {
  challenge_id: string;
  challenge: string;
  old_signature: string;
  new_signature: string;
}): Promise<{ state: 'ACTIVE'; next: 'READY' }> {
  return apiPost('/api/devices/app/key-rotation/verify', proof);
}

// ---- 오류 문구 ----

const MESSAGES: Record<string, string> = {
  INVALID_LOGIN: '아이디나 비밀번호가 맞지 않아요.',
  AUTHENTICATION_REQUIRED: '로그인이 필요해요.',
  PRIMARY_AUTH_REQUIRED: '아이디와 비밀번호로 먼저 로그인해주세요.',
  MFA_REQUIRED: '2차 인증이 필요해요. 다시 로그인해주세요.',
  FRESH_MFA_REQUIRED: '인증 시간이 지났어요. 다시 로그인해주세요.',
  DEVICE_REGISTRATION_REQUIRED: '아직 계정을 켜지 않았어요. 웹에서 먼저 시작해주세요.',
  APP_DEVICE_REQUIRED: '이 앱 기기를 먼저 등록해야 해요.',
  APP_DEVICE_ALREADY_REGISTERED:
    '이 계정에는 다른 휴대폰이 연결돼 있어요. 앱을 다시 설치했거나 휴대폰을 바꿨다면 학교 관리자에게 기기 초기화를 요청해주세요.',
  INVALID_APP_HANDOFF: 'QR이 만료됐거나 이미 쓰였어요. 웹에서 QR을 다시 띄워주세요.',
  DEVICE_PROOF_REQUIRED: '등록된 앱 기기 확인이 필요해요.',
  INVALID_DEVICE_KEY: '기기 보안 키 형식이 맞지 않아요. 앱을 업데이트한 뒤 다시 시도해주세요.',
  INVALID_DEVICE_SIGNATURE: '기기 확인에 실패했어요. 다시 시도해주세요.',
  INVALID_DEVICE_CHALLENGE: '기기 확인 시간이 지났어요. 다시 시도해주세요.',
  DEVICE_KEY_UNAVAILABLE: '이 앱에서는 기기 보안 키를 쓸 수 없어요. 학맞통 개발 빌드나 정식 앱으로 열어주세요.',
  BIOMETRIC_CANCELLED: '지문·얼굴 인식을 취소했어요.',
  BIOMETRIC_LOCKOUT: '인식에 여러 번 실패해 잠시 잠겼어요. 휴대폰 잠금을 풀고 다시 시도하거나 아이디와 비밀번호로 로그인해주세요.',
  BIOMETRIC_UNAVAILABLE: '이 휴대폰에 등록된 지문이나 얼굴이 없어요. 휴대폰 설정에서 등록한 뒤 다시 시도해주세요.',
  BIOMETRIC_KEY_INVALIDATED:
    '휴대폰의 지문·얼굴 정보가 바뀌어 이 휴대폰의 로그인 키를 쓸 수 없어요. 학교 관리자에게 기기 초기화를 요청한 뒤 웹 QR로 다시 연결해주세요.',
  BIOMETRIC_FAILED: '지문·얼굴을 확인하지 못했어요. 다시 시도하거나 아이디와 비밀번호로 로그인해주세요.',
  BIOMETRIC_UPGRADE_EXPIRED: '로그인한 지 2분이 지나 지금은 바꿀 수 없어요. 다음에 로그인할 때 다시 켜주세요.',
  DEVICE_LOGIN_FAILED: '지문·얼굴 로그인에 실패했어요. 아이디와 비밀번호로 로그인해주세요.',
  DEVICE_KEY_MISSING: '이 기기에 등록 키가 없어요. 앱을 다시 설치했거나 기기를 바꿨다면 학교 관리자에게 기기 초기화를 요청해주세요.',
  SESSION_CHANGED: '로그인 상태가 바뀌었어요. 처음부터 다시 로그인해주세요.',
  PASSWORD_POLICY: '쓸 수 없는 비밀번호예요. 10자 이상으로, 아이디·임시 비밀번호·흔한 비밀번호와 다르게 정해주세요.',
  PASSWORD_CHANGE_REQUIRED: '임시 비밀번호예요. 새 비밀번호를 정한 뒤 다시 로그인해주세요.',
  TEMPORARY_PASSWORD_INVALID: '임시 비밀번호가 맞지 않거나 만료됐어요. 관리자에게 다시 발급받아주세요.',
  PASSKEY_CANCELLED: '패스키 확인을 취소했어요.',
  PASSKEY_NO_CREDENTIAL:
    '이 휴대폰에 학맞통 패스키가 없어요. 웹에서 만든 패스키가 이 휴대폰(같은 Google·Apple 계정)에 동기화돼 있는지 확인해주세요.',
  PASSKEY_UNAVAILABLE: '이 앱에서는 패스키를 쓸 수 없어요. 앱을 최신 버전으로 업데이트해주세요.',
  PASSKEY_NO_ACTIVITY: '패스키 창을 띄우지 못했어요. 다시 시도해주세요.',
  PASSKEY_INVALID_REQUEST: '패스키 요청 형식이 맞지 않아요. 앱을 업데이트한 뒤 다시 시도해주세요.',
  PASSKEY_FAILED: '패스키를 확인하지 못했어요. 다시 시도해주세요.',
  INVALID_CREDENTIAL: '이 계정의 패스키가 아니에요. 계정에 등록한 패스키로 확인해주세요.',
  INVALID_CEREMONY: '패스키 확인 시간이 지났어요. 다시 시도해주세요.',
  TRANSFER_CONFIRMATION_REQUIRED: '다른 기기에 로그인돼 있어요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 쓸 수 있어요.',
  STATE_CONFLICT: '계정 상태가 맞지 않아요. 처음부터 다시 로그인해주세요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 다시 시도해주세요.',
  RATE_LIMITED: '시도가 너무 많아요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_UNAVAILABLE: '인증 서버를 쓸 수 없어요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_BUSY: '인증 서버가 바빠요. 잠시 후 다시 시도해주세요.',
  INVALID_REQUEST: '입력한 내용을 확인해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

export function authErrorMessage(e: unknown, fallback = '로그인하지 못했어요. 다시 시도해주세요.'): string {
  const code = e instanceof ApiError ? e.code : '';
  return MESSAGES[code] ?? fallback;
}
