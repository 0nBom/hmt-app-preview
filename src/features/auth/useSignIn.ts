import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { ApiError, isApiConfigured } from '@/lib/api/client';
import {
  activationOptions,
  activationVerify,
  authErrorMessage,
  devSessionErrorMessage,
  fetchSession,
  issuedActivationOptions,
  issueRegistrationCode,
  login,
  passkeyOptions,
  passkeyVerify,
  startDevSession,
  type DevSessionInput,
  type Session,
} from './api';
import { useAuth } from './AuthContext';
import { connectWithHandoff, hasDeviceKey, registerAppDevice, verifyAppDevice } from './deviceKey';
import { createPasskey, getPasskeyAssertion } from './passkey';

/**
 * credentials: 아이디·비밀번호
 * issued:      관리자가 발급한 계정 첫 활성화 (아이디·일회용 코드·새 비밀번호 → 패스키 만들기)
 * passkey:     패스키 2차 인증 (웹은 사용자 동작이 있어야 WebAuthn 을 부를 수 있어 버튼으로 시작)
 * transfer:    다른 곳(웹·이전 로그인 등)에 활성 로그인이 있음 → 여기서 계속할지 확인 (동시 로그인 1개 규칙).
 *              기기 1대 제한은 서버의 앱 기기 등록이 맡는다.
 * register:    아직 패스키가 없음 → 이 기기에 패스키 등록
 * app-device:  이 기기를 처음 등록 (기기 키를 만들어 공개키 등록 + 서명). 패스키 뒤 자동으로 진행
 * device-verify: 등록해 둔 기기 키로 서명해 세션을 켠다. 패스키 뒤 자동으로 진행
 *              (교육청·학교 관리자 계정은 기기 단계 없이 바로 READY)
 * scan:        웹에서 "앱 연결"로 띄운 QR을 읽어 기기 키로 서명하고 바로 들어간다 (KAN-89).
 *              첫 연결이면 기기 등록도 함께 끝난다. 앱(서버 연결)의 첫 화면이다.
 */
export type SignInStep =
  | 'checking'
  | 'credentials'
  | 'issued'
  | 'passkey'
  | 'transfer'
  | 'register'
  | 'app-device'
  | 'device-verify'
  | 'scan';

/** 휴대폰 앱은 QR 연결로 시작한다. 웹 미리보기와 시연 모드는 아이디·비밀번호로 시작한다. */
export const START_STEP: SignInStep = isApiConfigured && Platform.OS !== 'web' ? 'scan' : 'credentials';

/**
 * 휴대폰 앱이라도 이 휴대폰을 한 번 QR로 연결해 기기 키가 있으면, 그다음부터는 아이디·비밀번호로 시작한다.
 * (비밀번호 로그인 뒤 서버가 VERIFY_APP_DEVICE 를 주면 follow 가 기기 키로 서명해 바로 들어간다)
 */
async function firstStep(): Promise<SignInStep> {
  if (START_STEP !== 'scan') return START_STEP;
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
  const alive = useRef(true);

  /** 서버가 알려준 다음 단계로 간다. 기기 단계는 사용자 동작 없이 바로 진행하고 다시 세션을 확인한다. */
  const follow = async (s: Session): Promise<void> => {
    setLoginId(s.login_id);
    switch (s.next) {
      case 'READY':
        signedIn();
        router.replace('/home');
        return;
      case 'PASSKEY':
        setStep('passkey');
        return;
      case 'REGISTER_DEVICE':
        setStep('register');
        return;
      case 'REGISTER_APP_DEVICE':
        setStep('app-device');
        await registerAppDevice();
        return follow(await fetchSession());
      case 'VERIFY_APP_DEVICE':
        setStep('device-verify');
        await verifyAppDevice();
        return follow(await fetchSession());
    }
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
      } else if (e instanceof ApiError && e.code === 'TRANSFER_CONFIRMATION_REQUIRED') {
        setStep('transfer');
      } else if (e instanceof ApiError && (e.code === 'FRESH_MFA_REQUIRED' || e.code === 'MFA_REQUIRED')) {
        // 기기 등록은 패스키 인증 후 2분 안에 해야 한다. 패스키부터 다시 한다.
        setStep('passkey');
        setError(authErrorMessage(e));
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
      // 시연 모드: 서버가 없으니 형식만 맞으면 통과시키고 패스키 없이 잠금 해제로 보낸다.
      // 직무는 관리자가 계정을 발급할 때 정하므로 앱에서 고르지 않는다.
      if (!isApiConfigured) {
        setLoginId(loginId.trim());
        router.replace('/unlock');
        return;
      }
      await login(loginId, password);
      await follow(await fetchSession());
    });


  /**
   * 개발 전용(isDevSession): hmt-web-preview 와 같은 로컬 서버에 가짜 세션을 만든다.
   * 웹에서 명렬표를 올린 학교 코드·학년도를 넣으면 같은 학생 목록을 본다.
   */
  const signInDev = (input: DevSessionInput) =>
    run(async () => {
      setNotice(null);
      await startDevSession(input);
      await follow(await fetchSession());
    }, devSessionErrorMessage);

  const verifyPasskey = (approveTransfer = false) =>
    run(async () => {
      const { ceremony_id, publicKey } = await passkeyOptions(approveTransfer);
      const credential = await getPasskeyAssertion(publicKey);
      await passkeyVerify(ceremony_id, credential);
      await follow(await fetchSession());
    });

  /** 기기 단계에서 실패했을 때 다시 시도. 세션 상태부터 다시 본다. */
  const retryDevice = () => run(async () => follow(await fetchSession()));

  /**
   * 비밀번호만 확인된 상태에서 패스키가 없으면, 등록 코드를 받아 이 기기에 패스키를 만든다.
   * 끝나면 서버가 비밀번호+패스키로 다시 로그인하라고 한다.
   */
  const registerPasskey = () =>
    run(async () => {
      const { registration_code } = await issueRegistrationCode();
      const { ceremony_id, publicKey } = await activationOptions(registration_code);
      await activationVerify(ceremony_id, await createPasskey(publicKey));
      setStep('credentials');
      setNotice('패스키를 등록했어요. 아이디와 비밀번호로 다시 로그인해주세요.');
    });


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
      await follow(await fetchSession());
    });

  /**
   * 관리자가 발급한 계정의 첫 활성화. 끝나면 서버가 비밀번호+패스키로 다시 로그인하라고 한다
   * (activation/verify → next=PASSWORD_AND_PASSKEY_LOGIN). 아이디는 로그인 화면에 채워 둔다.
   */
  const activateIssued = (input: { login_id: string; activation_code: string; password: string }) =>
    run(async () => {
      if (!isApiConfigured) {
        setStep('credentials');
        setNotice('시연 모드라 계정을 켠 것으로 처리했어요. 방금 정한 비밀번호로 로그인해주세요.');
        return;
      }
      const { ceremony_id, publicKey } = await issuedActivationOptions(input);
      await activationVerify(ceremony_id, await createPasskey(publicKey));
      setStep('credentials');
      setNotice('계정을 켰어요. 방금 정한 비밀번호로 로그인해주세요.');
    });

  /**
   * 이미 로그인된 세션이 있는지 보고 이어서 진행한다.
   * 서버가 "로그인 안 됨"(4xx)이라고 답할 때만 로그인 첫 화면으로 간다. 429·5xx·네트워크 오류는
   * 세션이 살아 있을 수 있으니 로그아웃처럼 보내지 않고 다시 시도하게 한다.
   */
  const checkSession = async () => {
    const first = await firstStep();
    if (!alive.current) return;
    setStartStep(first);
    // 시연 모드(서버 주소 없음)는 확인할 세션이 없으니 바로 로그인 첫 화면을 보여준다
    if (!isApiConfigured) {
      setStep(first);
      return;
    }
    try {
      const s = await fetchSession();
      if (alive.current) void run(() => follow(s));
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
    setStep(s);
  };

  return {
    step,
    busy,
    error,
    notice,
    signIn,
    signInDev,
    activateIssued,
    verifyPasskey,
    registerPasskey,
    connectWithQr,
    retryDevice,
    recheck,
    startStep,
    goTo,
  };
}
