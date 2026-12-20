import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { isEducationAdmin } from '@/features/education/stats';
import { ApiError } from '@/lib/api/client';
import { authErrorMessage, changeTemporaryPassword, fetchSession, login, type Session } from './api';
import { useAuth } from './AuthContext';
import {
  appLockEnabled,
  canUpgradeToBiometric,
  connectWithHandoff,
  deviceLoginId,
  enableAppLock,
  hasDeviceKey,
  loginWithDeviceKey,
  registerAppDevice,
  rememberLoginId,
  savedLoginId,
  unlockApp,
  upgradeToBiometricKey,
  verifyAppDevice,
} from './deviceKey';
import { passkeyAvailable, signInWithPasskey } from './passkey';

/**
 * 학교 교직원의 2차 인증은 기기 키 서명이다(웹 QR로 연결한 휴대폰).
 * 교육청 관리자는 기기 등록 대상이 아니라서 비밀번호 다음에 패스키로 확인하고 관할 학교 통계로 간다.
 * 계정 처음 켜기(일회용 코드 + 패스키)는 웹에서 한다.
 *
 * credentials:   아이디·비밀번호
 * app-device:    이 기기를 처음 등록 (기기 키를 만들어 공개키 등록 + 서명). 자동으로 진행
 * device-verify: 등록해 둔 기기 키로 서명해 세션을 켠다. 자동으로 진행
 *                (교육청·학교 관리자 계정은 기기 단계 없이 바로 READY)
 * scan:          웹에서 "앱 연결"로 띄운 QR을 읽어 기기 키로 서명하고 바로 들어간다 (KAN-89).
 *                첫 연결이면 기기 등록도 함께 끝난다. 앱(서버 연결)의 첫 화면이다.
 * web-required:  서버가 패스키를 요구함(next=PASSKEY·REGISTER_DEVICE)인데 QR을 읽을 수 없는 곳(웹 미리보기).
 *                휴대폰 앱은 이때 scan 으로 보내 QR로 연결하게 한다.
 * biometric:     생체인증 키로 연결한 휴대폰. 지문·얼굴만 확인하고 비밀번호 없이 들어간다 (hmt-backend docs/device-login.md).
 *                취소하면 아이디·비밀번호로 간다.
 * offer-biometric: 예전(생체인증 없는) 키로 연결했거나 아이디·비밀번호로 처음 등록한 휴대폰에서 방금 로그인했다.
 *                묻지 않고 바로 생체인증 키로 바꾸고, 일시 오류로 실패했을 때만 다시 켜기·나중에를 보여준다.
 *                서버는 로그인 뒤 120초 안에만 키 교체를 받는다.
 * unlock:        앱 잠금. 한 번 로그인한 휴대폰은 서버 세션이 남아 있어도 지문·얼굴을 확인해야 들어간다(토스처럼).
 *                비밀번호 없는 로그인(biometric)을 못 쓰는 계정·서버에서도 이 휴대폰에서 확인한다. 실패하면 아이디·비밀번호로 간다.
 * change-password: 관리자가 발급한 임시 비밀번호로 로그인했다(서버 403 PASSWORD_CHANGE_REQUIRED, 세션 없음).
 *                새 비밀번호를 정하면 그 비밀번호로 바로 다시 로그인한다.
 * passkey:       서버가 비밀번호 다음에 패스키를 요구한다(next=PASSKEY). 교육청 관리자는 패스키로 확인하고,
 *                학교 선생님은 기존처럼 웹 QR로 이 휴대폰을 연결한다. 패스키를 못 쓰는 빌드면 바로 QR로 간다.
 * passkey-transfer: 다른 기기에 이미 로그인돼 있다(409 TRANSFER_CONFIRMATION_REQUIRED). 옮길지 묻는다.
 */
export type SignInStep =
  | 'checking'
  | 'credentials'
  | 'app-device'
  | 'device-verify'
  | 'scan'
  | 'web-required'
  | 'biometric'
  | 'offer-biometric'
  | 'unlock'
  | 'change-password'
  | 'passkey'
  | 'passkey-transfer';

/** 서버가 패스키를 요구할 때 갈 곳. 휴대폰은 QR 연결, 웹 미리보기는 안내 화면 */
const NEEDS_LINK_STEP: SignInStep = Platform.OS === 'web' ? 'web-required' : 'scan';
const NEEDS_LINK_NOTICE = '이 휴대폰은 아직 계정에 연결되지 않았어요. 웹에 뜬 QR로 연결해주세요.';

/** 휴대폰 앱은 QR 연결로 시작한다. 웹 미리보기는 아이디·비밀번호로 시작한다. */
export const START_STEP: SignInStep = Platform.OS !== 'web' ? 'scan' : 'credentials';

/**
 * 휴대폰 앱이라도 이 휴대폰을 한 번 QR로 연결해 기기 키가 있으면, 그다음부터는 아이디·비밀번호로 시작한다.
 * (비밀번호 로그인 뒤 서버가 VERIFY_APP_DEVICE 를 주면 follow 가 기기 키로 서명해 바로 들어간다)
 */
async function firstStep(): Promise<SignInStep> {
  if (START_STEP !== 'scan') return START_STEP;
  if (await deviceLoginId()) return 'biometric';
  return (await hasDeviceKey()) ? 'credentials' : 'scan';
}

/** initialCode: 시스템 카메라로 연 앱 연결 링크의 코드. 있으면 세션 확인 대신 바로 연결한다. */
export function useSignIn(initialCode?: string) {
  const { setLoginId, signedIn } = useAuth();
  const [step, setStep] = useState<SignInStep>(initialCode ? 'scan' : 'checking');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** 로그인 첫 화면. 기기 키를 확인하기 전에는 기본값 */
  const [startStep, setStartStep] = useState<SignInStep>(START_STEP);
  /** 마지막으로 로그인한 아이디 (아이디 입력칸 미리 채우기) */
  const [lastLoginId, setLastLoginId] = useState<string | null>(null);
  const alive = useRef(true);
  /** change-password 단계에서 쓸 아이디·임시 비밀번호. 바꾸거나 다른 단계로 가면 지운다 */
  const temporary = useRef<{ loginId: string; password: string } | null>(null);

  /**
   * 로그인을 마친 뒤 갈 첫 화면. 교육청 관리자는 관할 학교 통계, 그 밖에는 홈.
   * 관할 학교 목록을 읽을 수 있는지로 고른다. 확인하지 못하면 홈으로 간다(홈의 API 가 다시 권한을 본다).
   */
  const landing = async (): Promise<'/home' | '/education/stats'> =>
    (await isEducationAdmin().catch(() => false)) ? '/education/stats' : '/home';

  /**
   * 서버가 알려준 다음 단계로 간다. 기기 단계는 사용자 동작 없이 바로 진행하고 다시 세션을 확인한다.
   * justLoggedIn: 방금 아이디·비밀번호나 QR로 로그인했다(키 교체는 로그인 뒤 120초 안에만 된다).
   */
  const follow = async (s: Session, justLoggedIn = false): Promise<void> => {
    setLoginId(s.login_id);
    switch (s.next) {
      case 'READY':
        signedIn();
        await rememberLoginId(s.login_id).catch(() => {});
        await enableAppLock().catch(() => {});
        // 지문·얼굴 로그인이 꺼진 채로 연결된 휴대폰이면 묻지 않고 바로 켠다(키 교체는 로그인 뒤 120초 안에만 된다).
        // 켜지 못하면 다음 로그인 때 다시 시도한다. 일시 오류만 화면에 남겨 다시 켜거나 넘어가게 한다.
        if (justLoggedIn && (await canUpgradeToBiometric())) {
          setStep('offer-biometric');
          if (!(await tryEnableBiometric())) return;
        }
        router.replace(await landing());
        return;
      case 'PASSKEY':
        // 교육청 관리자는 패스키로 확인한다. 이 빌드에서 패스키를 못 쓰면 기존처럼 QR 연결로 간다
        if (await passkeyAvailable()) setStep('passkey');
        else needsLink();
        return;
      case 'REGISTER_DEVICE':
        needsLink();
        return;
      case 'REGISTER_APP_DEVICE':
        setStep('app-device');
        await registerAppDevice();
        return follow(await fetchSession(), justLoggedIn);
      case 'VERIFY_APP_DEVICE':
        setStep('device-verify');
        await verifyAppDevice();
        return follow(await fetchSession(), justLoggedIn);
    }
  };


  /**
   * 생체인증 키로 바꾼다. 홈으로 가도 되면 true.
   * 취소·서버 미지원(404·405)·120초 초과는 조용히 넘어가고 다음 로그인 때 다시 시도한다.
   */
  const tryEnableBiometric = async (): Promise<boolean> => {
    try {
      await upgradeToBiometricKey();
      return true;
    } catch (e) {
      if (
        e instanceof ApiError &&
        (['BIOMETRIC_CANCELLED', 'FRESH_MFA_REQUIRED'].includes(e.code) || e.status === 404 || e.status === 405)
      ) {
        return true;
      }
      setError(authErrorMessage(e));
      return false;
    }
  };

  /** 이 기기가 아직 계정에 연결되지 않았다. 앱에서는 패스키 대신 웹 QR로 연결한다. */
  const needsLink = () => {
    if (NEEDS_LINK_STEP === 'scan') setNotice(NEEDS_LINK_NOTICE);
    setStep(NEEDS_LINK_STEP);
  };

  const run = async (task: () => Promise<void>, message = authErrorMessage) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      if (message !== authErrorMessage) {
        setError(message(e));
      } else if (e instanceof ApiError && (e.code === 'FRESH_MFA_REQUIRED' || e.code === 'MFA_REQUIRED')) {
        needsLink();
      } else if (
        e instanceof ApiError &&
        (e.code === 'SESSION_CHANGED' || e.code === 'STATE_CONFLICT' || e.code === 'AUTHENTICATION_REQUIRED')
      ) {
        setStep(startStep);
        setError(authErrorMessage(e));
      } else {
        setError(authErrorMessage(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const signIn = (loginId: string, password: string) =>
    run(async () => {
      setNotice(null);
      temporary.current = null;
      try {
        await login(loginId, password);
      } catch (e) {
        // 임시 비밀번호: 세션 없이 403. 새 비밀번호를 정하는 단계로 간다
        if (e instanceof ApiError && e.code === 'PASSWORD_CHANGE_REQUIRED') {
          temporary.current = { loginId: loginId.trim(), password };
          setNotice(authErrorMessage(e));
          setStep('change-password');
          return;
        }
        throw e;
      }
      await follow(await fetchSession(), true);
    });

  /**
   * change-password: 임시 비밀번호를 쓰고 새 비밀번호를 정한 뒤, 새 비밀번호로 바로 다시 로그인한다.
   * 다시 로그인하다 막히면(기기 연결 필요 등) 그다음 단계는 평소 로그인과 같다.
   */
  const changePassword = (newPassword: string) =>
    run(async () => {
      const t = temporary.current;
      if (!t) {
        setStep('credentials');
        return;
      }
      try {
        await changeTemporaryPassword(t.loginId, t.password, newPassword);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'INVALID_LOGIN') {
          throw new ApiError('TEMPORARY_PASSWORD_INVALID', e.status);
        }
        throw e;
      }
      temporary.current = null;
      setNotice('새 비밀번호로 바꿨어요. 이 비밀번호로 다시 로그인할게요.');
      try {
        await login(t.loginId, newPassword);
      } catch (e) {
        setStep('credentials');
        setNotice('새 비밀번호로 바꿨어요. 새 비밀번호로 다시 로그인해주세요.');
        throw e;
      }
      setNotice(null);
      await follow(await fetchSession(), true);
    });

  /**
   * passkey: 휴대폰 패스키로 확인해 세션을 켠다(교육청 관리자).
   * 다른 기기에 로그인돼 있으면 passkey-transfer 에서 묻고 approveTransfer 로 다시 부른다.
   */
  const confirmPasskey = (approveTransfer = false) =>
    run(async () => {
      setNotice(null);
      try {
        await signInWithPasskey(approveTransfer);
      } catch (e) {
        if (e instanceof ApiError && e.code === 'TRANSFER_CONFIRMATION_REQUIRED') {
          setStep('passkey-transfer');
          return;
        }
        if (e instanceof ApiError && e.code === 'PASSKEY_CANCELLED') {
          setStep('passkey');
          return;
        }
        setStep('passkey');
        throw e;
      }
      await follow(await fetchSession(), true);
    });

  /** passkey: 학교 선생님은 패스키 대신 웹 QR로 이 휴대폰을 연결한다 */
  const linkWithQr = () => {
    setError(null);
    needsLink();
  };

  /**
   * 지문·얼굴로 로그인 (비밀번호 없음). 실패하거나 취소하면 아이디·비밀번호 화면으로 간다
   * (인식 창의 취소 버튼도 "아이디로 로그인"이다). 키를 영영 못 쓰게 됐으면 QR 연결로 간다.
   * 서버가 거절하면(INVALID_DEVICE_CHALLENGE: 계정·기기 상태는 알려주지 않는다) 아이디·비밀번호로 안내한다.
   */
  const signInWithBiometric = () =>
    run(async () => {
      setNotice(null);
      try {
        await loginWithDeviceKey();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'BIOMETRIC_KEY_INVALIDATED') {
          setStep('scan');
          throw e;
        }
        setStep('credentials');
        if (e instanceof ApiError && e.code === 'BIOMETRIC_CANCELLED') return;
        if (e instanceof ApiError && e.code === 'INVALID_DEVICE_CHALLENGE') {
          throw new ApiError('DEVICE_LOGIN_FAILED', e.status);
        }
        throw e;
      }
      await follow(await fetchSession());
    });

  /** unlock: 지문·얼굴로 앱 잠금을 풀고 남은 세션으로 들어간다. 실패하거나 취소하면 아이디·비밀번호로 간다. */
  const unlock = () =>
    run(async () => {
      setNotice(null);
      try {
        await unlockApp();
      } catch (e) {
        setStep('credentials');
        if (e instanceof ApiError && e.code === 'BIOMETRIC_CANCELLED') return;
        throw e;
      }
      await follow(await fetchSession());
    });

  /** offer-biometric: 생체인증 키로 바꾸고 홈으로 간다. 로그인한 지 오래돼 서버가 거절하면 다음 로그인 때 다시 묻는다. */
  const enableBiometric = () =>
    run(async () => {
      try {
        await upgradeToBiometricKey();
      } catch (e) {
        if (e instanceof ApiError && e.code === 'BIOMETRIC_CANCELLED') return;
        // 키 교체 API 가 아직 없는 서버(기기 로그인 배포 전)면 조용히 넘어가고 다음 로그인 때 다시 묻는다
        if (e instanceof ApiError && (e.status === 404 || e.status === 405)) {
          router.replace('/home');
          return;
        }
        if (e instanceof ApiError && e.code === 'FRESH_MFA_REQUIRED') {
          throw new ApiError('BIOMETRIC_UPGRADE_EXPIRED', e.status);
        }
        throw e;
      }
      router.replace('/home');
    });

  /** offer-biometric: 지금은 그대로 쓴다 */
  const skipBiometric = () => router.replace('/home');



  /** 기기 단계에서 실패했을 때 다시 시도. 세션 상태부터 다시 본다. */
  const retryDevice = () => run(async () => follow(await fetchSession()));

  /**
   * 웹 "앱 연결" QR의 일회용 코드로 이 기기를 연결한다 (hmt-backend docs/qr-app-login.md).
   * bootstrap(client.ts) → app-handoffs/options → 기기 키 서명 → app-handoffs/verify → 세션 READY.
   * 응답을 놓쳐 다시 시도하면 코드는 이미 쓰였으니(INVALID_APP_HANDOFF) 먼저 지금 로그인됐는지 본다.
   */
  const connectWithQr = (code: string) =>
    run(async () => {
      setStep('scan');
      setNotice(null);
      try {
        await connectWithHandoff(code);
      } catch (e) {
        const missed =
          e instanceof ApiError && ['INVALID_APP_HANDOFF', 'NETWORK_ERROR', 'TIMEOUT'].includes(e.code);
        const s = missed ? await fetchSession().catch(() => null) : null;
        if (s?.next !== 'READY') throw e;
      }
      await follow(await fetchSession(), true);
    });

  /**
   * 이미 로그인된 세션이 있는지 보고 이어서 진행한다. 지문·얼굴 로그인을 켠 휴대폰은 세션이 있어도 지문·얼굴부터 본다.
   * 서버가 "로그인 안 됨"(4xx)이라고 답할 때만 로그인 첫 화면으로 간다. 429·5xx·네트워크 오류는
   * 세션이 살아 있을 수 있으니 로그아웃처럼 보내지 않고 다시 시도하게 한다.
   */
  const checkSession = async () => {
    const first = await firstStep();
    const lastId = await savedLoginId().catch(() => null);
    if (!alive.current) return;
    setStartStep(first);
    setLastLoginId(lastId);
    // 지문·얼굴 로그인을 켠 휴대폰은 서버 세션이 남아 있어도 앱을 열 때마다 지문·얼굴부터 확인한다.
    // 성공하면 기기 키 서명으로 새 세션을 받고(device-login), 실패하거나 취소하면 아이디·비밀번호로 간다.
    if (first === 'biometric') {
      setStep('biometric');
      return;
    }
    try {
      const s = await fetchSession();
      if (!alive.current) return;
      // 세션이 남아 있어도 앱 잠금을 켠 휴대폰은 지문·얼굴부터 확인한다
      if (s.next === 'READY' && (await appLockEnabled().catch(() => false))) {
        if (alive.current) setStep('unlock');
        return;
      }
      void run(() => follow(s));
    } catch (e) {
      if (!alive.current) return;
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) setStep(first);
      else setError('서버에 연결하지 못했어요. 잠시 뒤 다시 시도해주세요.');
    }
  };

  const recheck = () => {
    setError(null);
    setNotice(null);
    setStep('checking');
    void checkSession();
  };

  // 링크로 받은 코드가 있으면 바로 연결하고, 없으면 세션부터 본다
  useEffect(() => {
    alive.current = true;
    if (initialCode) {
      void Promise.resolve().then(() => {
        if (alive.current) void connectWithQr(initialCode);
      });
    } else {
      void Promise.resolve().then(() => {
        if (alive.current) void checkSession();
      });
    }
    return () => {
      alive.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = (s: SignInStep) => {
    setError(null);
    setNotice(null);
    if (s !== 'change-password') temporary.current = null;
    setStep(s);
  };

  return {
    step,
    busy,
    error,
    notice,
    signIn,
    signInWithBiometric,
    unlock,
    enableBiometric,
    skipBiometric,
    lastLoginId,
    connectWithQr,
    retryDevice,
    recheck,
    startStep,
    goTo,
    changePassword,
    confirmPasskey,
    linkWithQr,
  };
}
