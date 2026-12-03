import { router } from 'expo-router';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api/client';
import {
  activationOptions,
  activationVerify,
  authErrorMessage,
  fetchSession,
  issuedActivationOptions,
  issueRegistrationCode,
  login,
  passkeyOptions,
  passkeyVerify,
  type Session,
} from './api';
import { useAuth } from './AuthContext';
import { createPasskey, getPasskeyAssertion } from './passkey';

/**
 * credentials: 아이디·비밀번호
 * issued:      관리자가 발급한 계정 첫 활성화 (아이디·일회용 코드·새 비밀번호 → 패스키 만들기)
 * passkey:     패스키 2차 인증 (웹은 사용자 동작이 있어야 WebAuthn 을 부를 수 있어 버튼으로 시작)
 * transfer:    다른 곳(웹·이전 로그인 등)에 활성 로그인이 있음 → 여기서 계속할지 확인 (동시 로그인 1개 규칙).
 *              기기 1대 제한은 서버의 앱 기기 등록이 맡는다.
 * register:    아직 패스키가 없음 → 이 기기에 패스키 등록
 * app-device:  앱 기기 등록 필요 (네이티브 증명 모듈이 필요해 아직 앱에서 진행할 수 없음)
 * scan:        웹 로그인 화면의 기기 등록 QR을 읽어 이 기기에 패스키를 만든다 (KAN-89).
 *              끝나면 아이디·비밀번호 → 패스키로 이어진다.
 */
export type SignInStep =
  'checking' | 'credentials' | 'issued' | 'passkey' | 'transfer' | 'register' | 'app-device' | 'scan';

export function useSignIn() {
  const { setLoginId, signedIn } = useAuth();
  const [step, setStep] = useState<SignInStep>('checking');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const follow = (s: Session) => {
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
        return;
    }
  };

  // 이미 로그인된 세션이 있으면 이어서 진행한다
  useEffect(() => {
    let alive = true;
    fetchSession().then(
      (s) => alive && follow(s),
      () => alive && setStep('credentials'),
    );
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (task: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await task();
    } catch (e) {
      if (e instanceof ApiError && e.code === 'TRANSFER_CONFIRMATION_REQUIRED') {
        setStep('transfer');
      } else if (e instanceof ApiError && (e.code === 'SESSION_CHANGED' || e.code === 'STATE_CONFLICT')) {
        setStep('credentials');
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
      await login(loginId, password);
      follow(await fetchSession());
    });


  const verifyPasskey = (approveTransfer = false) =>
    run(async () => {
      const { ceremony_id, publicKey } = await passkeyOptions(approveTransfer);
      const credential = await getPasskeyAssertion(publicKey);
      await passkeyVerify(ceremony_id, credential);
      follow(await fetchSession());
    });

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
   * 웹에서 받은 기기 등록 QR 코드로 이 기기에 패스키를 만든다.
   * bootstrap(client.ts) → activation/options → 패스키 생성 → activation/verify.
   * 서버는 활성화 뒤 비밀번호+패스키 로그인을 다시 요구하고, 그 로그인에서 기기 키가 등록된다.
   */
  const activateWithQr = (registrationCode: string) =>
    run(async () => {
      setNotice(null);
      const { ceremony_id, publicKey } = await activationOptions(registrationCode);
      await activationVerify(ceremony_id, await createPasskey(publicKey));
      setStep('credentials');
      setNotice('패스키를 만들었어요. 아이디와 비밀번호로 로그인해주세요.');
    });

  /**
   * 관리자가 발급한 계정의 첫 활성화. 끝나면 서버가 비밀번호+패스키로 다시 로그인하라고 한다
   * (activation/verify → next=PASSWORD_AND_PASSKEY_LOGIN). 아이디는 로그인 화면에 채워 둔다.
   */
  const activateIssued = (input: { login_id: string; activation_code: string; password: string }) =>
    run(async () => {
      const { ceremony_id, publicKey } = await issuedActivationOptions(input);
      await activationVerify(ceremony_id, await createPasskey(publicKey));
      setStep('credentials');
      setNotice('계정을 켰어요. 방금 정한 비밀번호로 로그인해주세요.');
    });

  const goTo = (s: SignInStep) => {
    setError(null);
    setNotice(null);
    setStep(s);
  };

  return { step, busy, error, notice, signIn, activateIssued, verifyPasskey, registerPasskey, activateWithQr, goTo };
}
