import { NativeModule, requireOptionalNativeModule } from 'expo';

/**
 * 패스키 확인 (WebAuthn get). 오류 code 는 ERR_PASSKEY_<이름>:
 * CANCELLED · NO_CREDENTIAL · UNAVAILABLE · NO_ACTIVITY · INVALID_REQUEST · FAILED
 */
declare class PasskeyModule extends NativeModule<{}> {
  isAvailableAsync(): Promise<boolean>;
  /** 서버의 PublicKeyCredentialRequestOptions(JSON 문자열) → 서버에 보낼 credential(JSON 문자열, base64url) */
  getAsync(requestJson: string): Promise<string>;
}

/** 네이티브 모듈이 없는 빌드(Expo Go, 예전 개발 빌드)에서는 null. */
export default requireOptionalNativeModule<PasskeyModule>('Passkey');
