import { NativeModule, requireOptionalNativeModule } from 'expo';

/** 생체인증 창에 보이는 글자 */
export type BiometricPrompt = { title?: string; subtitle?: string; cancel?: string };

/** AVAILABLE · NONE_ENROLLED(등록된 지문·얼굴 없음) · UNAVAILABLE(하드웨어 없음 등) */
export type BiometricStatus = 'AVAILABLE' | 'NONE_ENROLLED' | 'UNAVAILABLE';

/**
 * alias 를 비우면(null) 처음부터 쓰던 기본 키다. 생체인증 키는 alias(영소문자·숫자·-, 16자 이하)를 붙여 따로 둔다.
 * 오류 code 는 ERR_DEVICE_KEY_<이름>: CANCELLED · LOCKOUT · KEY_INVALIDATED · KEY_NOT_FOUND ·
 * BIOMETRIC_UNAVAILABLE · BIOMETRIC_FAILED · SIGN_FAILED 등.
 */
declare class DeviceKeyModule extends NativeModule<{}> {
  /** 저장된 키의 공개키(P-256 SPKI DER, 표준 Base64). 없으면 null. */
  getPublicKeyAsync(alias?: string | null): Promise<string | null>;
  /** 기존 키를 지우고 새 키를 만든다. biometric 이면 쓸 때마다 생체인증이 필요하다. 공개키(SPKI DER, 표준 Base64)를 준다. */
  createKeyAsync(alias?: string | null, biometric?: boolean): Promise<string>;
  /** 이 키가 쓸 때마다 생체인증을 요구하는지. 키가 없으면 false. */
  isBiometricKeyAsync(alias?: string | null): Promise<boolean>;
  biometricStatusAsync(): Promise<BiometricStatus>;
  /** 표준 Base64 바이트를 ECDSA SHA-256 으로 서명한다. 생체인증 키면 생체인증 창을 띄운다. DER 서명의 표준 Base64. */
  signAsync(messageBase64: string, alias?: string | null, prompt?: BiometricPrompt): Promise<string>;
  /** 키 없이 지문·얼굴만 확인한다(앱 잠금 풀기). 통과하면 끝나고, 아니면 오류(CANCELLED · LOCKOUT · BIOMETRIC_UNAVAILABLE · BIOMETRIC_FAILED). */
  authenticateAsync(prompt?: BiometricPrompt): Promise<void>;
  deleteKeyAsync(alias?: string | null): Promise<void>;
}

/** 네이티브 모듈이 없는 빌드(Expo Go 등)에서는 null. */
export default requireOptionalNativeModule<DeviceKeyModule>('DeviceKey');
