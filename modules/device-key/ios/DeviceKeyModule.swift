import ExpoModulesCore
import Foundation
import LocalAuthentication
import Security

/// 생체인증 창에 보이는 글자
struct PromptOptions: Record {
  @Field var title: String = "학맞통 로그인"
  @Field var subtitle: String? = nil
  @Field var cancel: String = "취소"
}

/// 앱 기기 키 (hmt-device-key-v1).
/// Secure Enclave 의 P-256 서명 키를 이 기기에만 보관한다(백업·동기화 안 함).
/// 시뮬레이터처럼 Secure Enclave 가 없으면 같은 속성의 키체인 키로 대신한다.
///
/// alias 를 비우면 처음부터 쓰던 기본 키다. 생체인증 키는 alias 를 붙여 따로 만든다
/// (키 교체 중에는 기존 키와 새 키가 함께 있어야 해서 이름을 나눈다).
/// 생체인증 키는 .biometryCurrentSet 이라 쓸 때마다 Face ID·Touch ID 를 거치고,
/// 생체정보가 바뀌면 다시 쓸 수 없다.
public class DeviceKeyModule: Module {
  private static let baseTag = "kr.hmt.app.device-key.v1"

  /// P-256 공개키 SPKI DER 앞부분. 뒤에 X9.63 비압축 점(65바이트)을 붙이면 SPKI 가 된다.
  private static let spkiHeader: [UInt8] = [
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
  ]

  public func definition() -> ModuleDefinition {
    Name("DeviceKey")

    /// 저장된 키의 공개키(SPKI DER, 표준 Base64). 없으면 nil.
    AsyncFunction("getPublicKeyAsync") { (alias: String?) -> String? in
      guard let key = try Self.loadPrivateKey(tag: try Self.tag(alias), context: nil) else { return nil }
      return try Self.spkiBase64(of: key)
    }

    /// 기존 키를 지우고 새 키를 만든 뒤 공개키(SPKI DER, 표준 Base64)를 준다. biometric 이면 쓸 때마다 생체인증.
    AsyncFunction("createKeyAsync") { (alias: String?, biometric: Bool?) -> String in
      let tag = try Self.tag(alias)
      if biometric == true && Self.biometricStatus() != "AVAILABLE" {
        throw DeviceKeyException("BIOMETRIC_UNAVAILABLE")
      }
      Self.deleteKey(tag: tag)
      let key = try Self.generateKey(tag: tag, biometric: biometric == true)
      return try Self.spkiBase64(of: key)
    }

    /// 이 키가 쓸 때마다 생체인증을 요구하는지. 키가 없으면 false.
    AsyncFunction("isBiometricKeyAsync") { (alias: String?) -> Bool in
      Self.hasBiometricFlag(tag: try Self.tag(alias))
    }

    /// 생체인증을 쓸 수 있는지: AVAILABLE · NONE_ENROLLED(등록된 얼굴·지문 없음) · UNAVAILABLE
    AsyncFunction("biometricStatusAsync") { () -> String in
      Self.biometricStatus()
    }

    /// 표준 Base64 로 받은 바이트를 ECDSA SHA-256 으로 서명한다. 결과는 DER 서명의 표준 Base64.
    /// 생체인증 키면 시스템이 Face ID·Touch ID 창을 띄우고, 통과해야 서명한다.
    /// 오류: CANCELLED(사용자 취소) · LOCKOUT(시도 초과) · BIOMETRIC_UNAVAILABLE · KEY_NOT_FOUND · SIGN_FAILED
    AsyncFunction("signAsync") { (messageBase64: String, alias: String?, prompt: PromptOptions?) -> String in
      guard let message = Data(base64Encoded: messageBase64) else {
        throw DeviceKeyException("INVALID_MESSAGE")
      }
      let options = prompt ?? PromptOptions()
      let context = LAContext()
      context.localizedReason = options.title
      context.localizedCancelTitle = options.cancel
      guard let key = try Self.loadPrivateKey(tag: try Self.tag(alias), context: context) else {
        throw DeviceKeyException("KEY_NOT_FOUND")
      }
      var error: Unmanaged<CFError>?
      guard let signature = SecKeyCreateSignature(
        key, .ecdsaSignatureMessageX962SHA256, message as CFData, &error
      ) as Data? else {
        let cause = error?.takeRetainedValue()
        throw DeviceKeyException(Self.signErrorName(cause), cause)
      }
      return signature.base64EncodedString()
    }

    /// 키 없이 지문·얼굴만 확인한다(앱 잠금 풀기). 통과하면 끝나고, 아니면 오류.
    /// 오류: CANCELLED · LOCKOUT · BIOMETRIC_UNAVAILABLE · BIOMETRIC_FAILED
    AsyncFunction("authenticateAsync") { (prompt: PromptOptions?, promise: Promise) in
      let options = prompt ?? PromptOptions()
      let context = LAContext()
      context.localizedCancelTitle = options.cancel
      context.localizedFallbackTitle = ""
      context.evaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, localizedReason: options.title) { ok, error in
        if ok {
          promise.resolve(nil)
          return
        }
        let code = (error as NSError?)?.code ?? 0
        let name: String
        switch code {
        case LAError.userCancel.rawValue, LAError.appCancel.rawValue, LAError.systemCancel.rawValue,
          LAError.userFallback.rawValue:
          name = "CANCELLED"
        case LAError.biometryLockout.rawValue:
          name = "LOCKOUT"
        case LAError.biometryNotAvailable.rawValue, LAError.biometryNotEnrolled.rawValue:
          name = "BIOMETRIC_UNAVAILABLE"
        default:
          name = "BIOMETRIC_FAILED"
        }
        promise.reject(DeviceKeyException(name))
      }
    }

    AsyncFunction("deleteKeyAsync") { (alias: String?) in
      Self.deleteKey(tag: try Self.tag(alias))
    }
  }

  /// 시뮬레이터에는 Secure Enclave 가 없다
  private static var hasSecureEnclave: Bool {
    #if targetEnvironment(simulator)
      return false
    #else
      return true
    #endif
  }

  private static func tag(_ alias: String?) throws -> Data {
    guard let alias, !alias.isEmpty else { return baseTag.data(using: .utf8)! }
    guard alias.range(of: "^[a-z0-9-]{1,16}$", options: .regularExpression) != nil else {
      throw DeviceKeyException("INVALID_ALIAS")
    }
    return "\(baseTag).\(alias)".data(using: .utf8)!
  }

  private static func biometricStatus() -> String {
    let context = LAContext()
    var error: NSError?
    if context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &error) {
      return "AVAILABLE"
    }
    if let error, error.code == LAError.biometryNotEnrolled.rawValue { return "NONE_ENROLLED" }
    return "UNAVAILABLE"
  }

  private static func signErrorName(_ error: CFError?) -> String {
    guard let error else { return "SIGN_FAILED" }
    let code = CFErrorGetCode(error)
    switch code {
    case Int(errSecUserCanceled), LAError.userCancel.rawValue, LAError.appCancel.rawValue,
      LAError.systemCancel.rawValue, LAError.userFallback.rawValue:
      return "CANCELLED"
    case LAError.biometryLockout.rawValue:
      return "LOCKOUT"
    case LAError.biometryNotAvailable.rawValue, LAError.biometryNotEnrolled.rawValue:
      return "BIOMETRIC_UNAVAILABLE"
    default:
      return "SIGN_FAILED"
    }
  }

  private static func generateKey(tag: Data, biometric: Bool) throws -> SecKey {
    let useEnclave = hasSecureEnclave
    var flags: SecAccessControlCreateFlags = useEnclave ? .privateKeyUsage : []
    if biometric { flags.insert(.biometryCurrentSet) }

    var error: Unmanaged<CFError>?
    guard let access = SecAccessControlCreateWithFlags(
      kCFAllocatorDefault,
      kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      flags,
      &error
    ) else {
      throw DeviceKeyException("KEY_CREATE_FAILED", error?.takeRetainedValue())
    }

    var attributes: [String: Any] = [
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecAttrKeySizeInBits as String: 256,
      kSecPrivateKeyAttrs as String: [
        kSecAttrIsPermanent as String: true,
        kSecAttrApplicationTag as String: tag,
        kSecAttrAccessControl as String: access,
        kSecAttrLabel as String: biometric ? "biometric" : "device",
      ],
    ]
    if useEnclave {
      attributes[kSecAttrTokenID as String] = kSecAttrTokenIDSecureEnclave
    }

    guard let key = SecKeyCreateRandomKey(attributes as CFDictionary, &error) else {
      throw DeviceKeyException("KEY_CREATE_FAILED", error?.takeRetainedValue())
    }
    return key
  }

  /// 키를 찾는다. context 를 주면 그 키를 쓸 때(서명) 생체인증 창에 이 글자를 쓴다.
  private static func loadPrivateKey(tag: Data, context: LAContext?) throws -> SecKey? {
    var query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag,
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecReturnRef as String: true,
    ]
    if let context {
      query[kSecUseAuthenticationContext as String] = context
    }
    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let item else {
      throw DeviceKeyException("KEY_READ_FAILED")
    }
    return (item as! SecKey)
  }

  /// 키를 만들 때 붙인 라벨로 생체인증 키인지 본다(키를 꺼내지 않아 인증 창이 뜨지 않는다)
  private static func hasBiometricFlag(tag: Data) -> Bool {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag,
      kSecReturnAttributes as String: true,
    ]
    var item: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &item) == errSecSuccess,
      let attrs = item as? [String: Any]
    else { return false }
    return (attrs[kSecAttrLabel as String] as? String) == "biometric"
  }

  private static func deleteKey(tag: Data) {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag,
    ]
    SecItemDelete(query as CFDictionary)
  }

  private static func spkiBase64(of privateKey: SecKey) throws -> String {
    var error: Unmanaged<CFError>?
    guard let publicKey = SecKeyCopyPublicKey(privateKey),
      let point = SecKeyCopyExternalRepresentation(publicKey, &error) as Data?,
      point.count == 65
    else {
      throw DeviceKeyException("PUBLIC_KEY_FAILED", error?.takeRetainedValue())
    }
    return (Data(spkiHeader) + point).base64EncodedString()
  }
}

final class DeviceKeyException: Exception, @unchecked Sendable {
  private let errorName: String
  private let detail: String?

  init(_ errorName: String, _ cause: CFError? = nil) {
    self.errorName = errorName
    self.detail = cause.map { ($0 as Error).localizedDescription }
    super.init()
  }

  override var reason: String {
    detail.map { "Device key error: \(errorName) (\($0))" } ?? "Device key error: \(errorName)"
  }

  override var code: String {
    "ERR_DEVICE_KEY_\(errorName)"
  }
}
