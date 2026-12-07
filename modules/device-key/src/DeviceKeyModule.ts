import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class DeviceKeyModule extends NativeModule<{}> {
  /** 저장된 키의 공개키(P-256 SPKI DER, 표준 Base64). 없으면 null. */
  getPublicKeyAsync(): Promise<string | null>;
  /** 기존 키를 지우고 새 키를 만든다. 공개키(SPKI DER, 표준 Base64)를 준다. */
  createKeyAsync(): Promise<string>;
  /** 표준 Base64 바이트를 ECDSA SHA-256 으로 서명한다. DER 서명의 표준 Base64. */
  signAsync(messageBase64: string): Promise<string>;
  deleteKeyAsync(): Promise<void>;
}

/** 네이티브 모듈이 없는 빌드(Expo Go 등)에서는 null. */
export default requireOptionalNativeModule<DeviceKeyModule>('DeviceKey');
