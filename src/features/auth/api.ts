/**
 * 인증·세션·기기 API. 기준: 학맞통 클라우드.openapi.json (FastAPI 0.2.0)
 *
 * 로그인 순서 (서버 GET /api/auth/session 의 next 가 다음 단계를 알려준다)
 *   1. GET  /api/auth/bootstrap            flow 쿠키 + CSRF 토큰 (client.ts 가 알아서 부른다)
 *   2. POST /api/auth/login                아이디·비밀번호 → PRIMARY_VERIFIED
 *   3. next = PASSKEY                      POST /api/auth/passkey/options → WebAuthn → /verify → ACTIVE
 *      next = REGISTER_DEVICE              아직 패스키가 없다. 등록 코드(QR)로 /api/auth/activation/* 진행
 *      next = REGISTER_APP_DEVICE          이 앱 기기를 등록해야 한다 (패스키 2FA 후 120초 안)
 *      next = VERIFY_APP_DEVICE            등록된 기기 키로 서명해야 세션이 ACTIVE 가 된다
 *      (교육청·학교 관리자는 기기 단계 없이 READY)
 *      next = READY                        끝. 학생·관찰·위기 API 를 쓸 수 있다
 *
 * 계정은 관리자가 발급한다(앱에서 가입하지 않는다. /api/auth/signup 은 410 ADMIN_ACCOUNT_REQUIRED).
 *   개발팀 CLI → 교육청 관리자 → 학교 관리자 → 교직원
 * 발급받은 사람은 아이디와 일회용 활성화 코드(43자, 30분 유효)를 받는다. 처음 한 번
 * /api/auth/activation/issued/options 에 아이디·코드·직접 정한 비밀번호를 보내고 패스키를 만들면 계정이 켜진다.
 * 관리자는 비밀번호를 알지 못한다. 그 뒤로는 위 순서대로 로그인한다.
 *
 * 비밀번호 바꾸기는 민감 작업 재인증으로 한다 (ACTIVE 세션 + 등록된 앱 기기 필요)
 *   POST /api/security/actions/options { action: PASSWORD_CHANGE, current_password, new_password }
 *   → 패스키 서명 → POST /api/security/actions/verify → { state: SIGNED_OUT } (모든 세션 종료, 다시 로그인)
 */
import type { DutyCode } from '@/constants/duties';
import { apiGet, apiPost, ApiError, isDevSession, markSignedOut, onSessionReset } from '@/lib/api/client';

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

/** WebAuthn 옵션. 바이너리 값은 base64url 문자열로 온다. */
export type AssertionOptions = {
  ceremony_id: string;
  publicKey: {
    challenge: string;
    timeout?: number;
    rpId: string;
    allowCredentials?: { id: string; type: 'public-key'; transports?: string[] }[];
    userVerification: 'required';
  };
};

export type RegistrationOptions = {
  ceremony_id: string;
  publicKey: {
    rp: { name: string; id: string };
    user: { id: string; name: string; displayName: string };
    challenge: string;
    pubKeyCredParams: { type: 'public-key'; alg: number }[];
    timeout?: number;
    excludeCredentials?: { id: string; type: 'public-key'; transports?: string[] }[];
    authenticatorSelection: {
      residentKey: 'required';
      requireResidentKey: boolean;
      userVerification: 'required';
    };
    attestation: 'none';
  };
};

export type AssertionCredential = {
  id: string;
  rawId: string;
  type: 'public-key';
  response: {
    clientDataJSON: string;
    authenticatorData: string;
    signature: string;
    userHandle: string | null;
  };
};

export type RegistrationCredential = {
  id: string;
  rawId: string;
  type: 'public-key';
  response: { clientDataJSON: string; attestationObject: string };
};

export type AppPlatform = 'IOS' | 'ANDROID';

export type AppDevice = { id: string; platform: AppPlatform; verified_at: string };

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
  purpose: 'REGISTER' | 'AUTHENTICATE';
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

/**
 * GET /api/auth/session — 세션이 없으면 AUTHENTICATION_REQUIRED
 * 개발용 로컬 서버는 next 없이 { state: ACTIVE, login_id } 만 준다. 그때는 READY 로 본다.
 */
export async function fetchSession(): Promise<Session> {
  const s = await apiGet<Session>('/api/auth/session');
  if (isDevSession && !s.next && s.state === 'ACTIVE') return { ...s, next: 'READY' };
  return s;
}

// ---- 개발용 가짜 세션 (isDevSession 일 때만) ----

export type DevSessionInput = { school_id: string; year: number; grade?: number; classroom?: number };

/**
 * POST /api/dev/session — hmt-web-preview 의 "개발용 세션 시작"과 같은 요청.
 * 인증 없이 학교 코드·학년도(선택: 학년·반) 범위의 세션 쿠키(hmt_dev_session)를 받는다.
 * 서버가 HMT_LOCAL_DEV_SESSION=1 로 켜져 있지 않으면 410.
 */
export function startDevSession(input: DevSessionInput): Promise<{ state: 'ACTIVE'; login_id: string }> {
  return apiPost('/api/dev/session', input);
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

// ---- 비밀번호 바꾸기 (민감 작업 재인증) ----

/**
 * POST /api/security/actions/options — 지금 비밀번호가 틀리면 INVALID_LOGIN, 규칙에 안 맞으면 PASSWORD_POLICY.
 * 받은 publicKey 로 패스키 서명을 만들어 securityActionVerify 에 보낸다.
 */
export function passwordChangeOptions(
  currentPassword: string,
  newPassword: string,
): Promise<AssertionOptions & { action: { action: 'PASSWORD_CHANGE' } }> {
  return apiPost('/api/security/actions/options', {
    action: 'PASSWORD_CHANGE',
    current_password: currentPassword,
    new_password: newPassword,
  });
}

/** POST /api/security/actions/verify — 비밀번호 바꾸기는 성공하면 모든 세션을 끝내고 SIGNED_OUT 을 준다. */
export function securityActionVerify(
  ceremonyId: string,
  credential: AssertionCredential,
): Promise<{ state: string }> {
  return apiPost('/api/security/actions/verify', { ceremony_id: ceremonyId, credential });
}

// ---- 패스키 2차 인증 ----

/**
 * POST /api/auth/passkey/options
 * 다른 곳에 활성 로그인이 있으면 TRANSFER_CONFIRMATION_REQUIRED 가 오고,
 * 사용자가 확인하면 approveTransfer=true 로 다시 부른다.
 */
export function passkeyOptions(approveTransfer = false): Promise<AssertionOptions> {
  return apiPost('/api/auth/passkey/options', { approve_transfer: approveTransfer });
}

export function passkeyVerify(
  ceremonyId: string,
  credential: AssertionCredential,
): Promise<{ state: 'PRIMARY_VERIFIED' | 'ACTIVE'; next: SessionNext }> {
  return apiPost('/api/auth/passkey/verify', { ceremony_id: ceremonyId, credential });
}

// ---- 계정 활성화 (최초 패스키 등록) ----

/**
 * POST /api/devices/registration-code — 비밀번호를 확인한 승인 계정 중 패스키가 없는 계정만.
 * 교무실 PC는 이 코드를 QR로 보여주고, 앱은 같은 코드를 activationOptions 에 넣는다.
 */
export function issueRegistrationCode(): Promise<{
  registration_code: string;
  expires_in: number;
  refresh_after: number;
}> {
  return apiPost('/api/devices/registration-code');
}

/** POST /api/auth/activation/options — 비밀번호를 확인한 계정의 첫 패스키 등록. registration-code 로 받은 코드를 보낸다. */
export function activationOptions(activationCode: string): Promise<RegistrationOptions> {
  return apiPost('/api/auth/activation/options', { activation_code: activationCode.trim() });
}

/** POST /api/auth/activation/issued/options — 관리자가 발급한 계정의 첫 활성화. 비밀번호는 15~128자. */
export function issuedActivationOptions(input: {
  login_id: string;
  activation_code: string;
  password: string;
}): Promise<RegistrationOptions> {
  return apiPost('/api/auth/activation/issued/options', {
    login_id: input.login_id.trim(),
    activation_code: input.activation_code.trim(),
    password: input.password,
  });
}

/** 성공하면 next=PASSWORD_AND_PASSKEY_LOGIN: 아이디·비밀번호로 다시 로그인한다. */
export function activationVerify(
  ceremonyId: string,
  credential: RegistrationCredential,
): Promise<{ state: 'ACCOUNT_ACTIVATED'; next: 'PASSWORD_AND_PASSKEY_LOGIN' }> {
  return apiPost('/api/auth/activation/verify', { ceremony_id: ceremonyId, credential });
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
 * public_key 는 기기 키의 P-256 SPKI DER 표준 Base64. 패스키 2FA 후 120초 안이어야 한다(FRESH_MFA_REQUIRED).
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
// 앱 세션을 받는다. 첫 연결이면 기기 등록도 함께 끝난다. 휴대폰에서는 아이디·비밀번호·패스키를 묻지 않는다.

/**
 * POST /api/auth/app-handoffs/options — 기기 공개키(P-256 SPKI DER 표준 Base64)를 이 연결에 묶는다.
 * binding_hash 는 64자리 hex. 이미 다른 키가 등록된 계정이면 409 APP_DEVICE_ALREADY_REGISTERED.
 */
export function appHandoffOptions(
  code: string,
  platform: AppPlatform,
  publicKey: string,
): Promise<{ binding_hash: string; expires_at: string }> {
  return apiPost('/api/auth/app-handoffs/options', { code, platform, public_key: publicKey });
}

/** POST /api/auth/app-handoffs/verify — 서명이 맞으면 QR이 소비되고 앱 세션 쿠키가 생긴다. */
export function appHandoffVerify(
  code: string,
  signature: string,
): Promise<{ state: 'ACTIVE'; next: 'READY' }> {
  return apiPost('/api/auth/app-handoffs/verify', { code, signature });
}

// ---- 오류 문구 ----

const MESSAGES: Record<string, string> = {
  INVALID_LOGIN: '아이디나 비밀번호가 맞지 않아요.',
  AUTHENTICATION_REQUIRED: '로그인이 필요해요.',
  PRIMARY_AUTH_REQUIRED: '아이디와 비밀번호로 먼저 로그인해주세요.',
  MFA_REQUIRED: '패스키 인증이 필요해요.',
  FRESH_MFA_REQUIRED: '패스키 인증을 다시 해주세요. 인증 후 2분 안에 진행해야 해요.',
  DEVICE_REGISTRATION_REQUIRED: '아직 등록된 패스키가 없어요. 이 기기에 패스키를 먼저 등록해주세요.',
  APP_DEVICE_REQUIRED: '이 앱 기기를 먼저 등록해야 해요.',
  APP_DEVICE_ALREADY_REGISTERED:
    '이 계정에는 다른 휴대폰이 연결돼 있어요. 앱을 다시 설치했거나 휴대폰을 바꿨다면 학교 관리자에게 기기 초기화를 요청해주세요.',
  INVALID_APP_HANDOFF: 'QR이 만료됐거나 이미 쓰였어요. 웹에서 QR을 다시 띄워주세요.',
  DEVICE_PROOF_REQUIRED: '등록된 앱 기기 확인이 필요해요.',
  INVALID_DEVICE_KEY: '기기 보안 키 형식이 맞지 않아요. 앱을 업데이트한 뒤 다시 시도해주세요.',
  INVALID_DEVICE_SIGNATURE: '기기 확인에 실패했어요. 다시 시도해주세요.',
  INVALID_DEVICE_CHALLENGE: '기기 확인 시간이 지났어요. 다시 시도해주세요.',
  DEVICE_KEY_UNAVAILABLE: '이 앱에서는 기기 보안 키를 쓸 수 없어요. 학맞통 개발 빌드나 정식 앱으로 열어주세요.',
  DEVICE_KEY_MISSING: '이 기기에 등록 키가 없어요. 앱을 다시 설치했거나 기기를 바꿨다면 학교 관리자에게 기기 초기화를 요청해주세요.',
  TRANSFER_CONFIRMATION_REQUIRED: '다른 곳에 로그인되어 있어요. 여기서 계속할지 확인해주세요.',
  SESSION_CHANGED: '로그인 상태가 바뀌었어요. 처음부터 다시 로그인해주세요.',
  INVALID_CEREMONY: '인증 시간이 지났어요. 다시 시도해주세요.',
  INVALID_CREDENTIAL: '패스키를 확인하지 못했어요. 다시 시도해주세요.',
  INVALID_ACTIVATION: '아이디나 코드가 맞지 않거나 코드가 만료됐어요. 관리자에게 새 코드를 받아주세요.',
  PASSWORD_POLICY: '비밀번호는 15자 이상으로 정해주세요.',
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 쓸 수 있어요.',
  STATE_CONFLICT: '계정 상태가 맞지 않아요. 처음부터 다시 로그인해주세요.',
  CSRF_REJECTED: '보안 확인에 실패했어요. 다시 시도해주세요.',
  RATE_LIMITED: '시도가 너무 많아요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_UNAVAILABLE: '인증 서버를 쓸 수 없어요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_BUSY: '인증 서버가 바빠요. 잠시 후 다시 시도해주세요.',
  INVALID_REQUEST: '입력한 내용을 확인해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
  PASSKEY_UNSUPPORTED: '이 기기에서는 패스키를 쓸 수 없어요. iOS 16·Android 9 이상에서 화면 잠금을 켜고 다시 시도해주세요.',
  PASSKEY_CANCELLED: '패스키 인증을 취소했어요.',
  PASSKEY_NO_CREDENTIAL: '이 기기에 저장된 패스키가 없어요. 패스키를 만든 기기나 같은 계정(iCloud·Google)으로 시도해주세요.',
  PASSKEY_NOT_CONFIGURED: '앱과 서버의 패스키 설정이 맞지 않아요. 관리자에게 알려주세요.',
  PASSKEY_FAILED: '패스키를 확인하지 못했어요. 다시 시도해주세요.',
};

export function authErrorMessage(e: unknown, fallback = '로그인하지 못했어요. 다시 시도해주세요.'): string {
  const code = e instanceof ApiError ? e.code : '';
  return MESSAGES[code] ?? fallback;
}

/** 개발용 가짜 세션 오류 문구. 로컬 서버는 오류 코드 없이 상태만 주는 경우가 있다. */
export function devSessionErrorMessage(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.status === 410) return '로컬 서버의 개발용 세션이 꺼져 있어요. HMT_LOCAL_DEV_SESSION=1 로 서버를 실행해주세요.';
    // 로컬 서버는 Host 가 localhost·127.0.0.1 일 때만 받는다(실기기에서 PC IP 로 붙으면 400)
    if (e.status === 400) return '로컬 서버가 요청을 거절했어요. localhost 로 연결해주세요(Android 에뮬레이터는 adb reverse).';
    if (e.status === 422) return '학교 코드·학년도·학년·반을 확인해주세요.';
    if (e.code === 'NETWORK_ERROR' || e.code === 'TIMEOUT') return '로컬 서버(8766)에 연결할 수 없어요. 서버가 켜져 있는지 확인해주세요.';
  }
  return authErrorMessage(e, '개발용 세션을 만들지 못했어요. 다시 시도해주세요.');
}
