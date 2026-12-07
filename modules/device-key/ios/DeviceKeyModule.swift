import ExpoModulesCore
import Foundation
import Security

/// 앱 기기 키 (hmt-device-key-v1).
/// Secure Enclave 의 P-256 서명 키 하나를 이 기기에만 보관한다(백업·동기화 안 함).
/// 시뮬레이터처럼 Secure Enclave 가 없으면 같은 속성의 키체인 키로 대신한다.
public class DeviceKeyModule: Module {
  private static let tag = "kr.hmt.app.device-key.v1".data(using: .utf8)!

  /// P-256 공개키 SPKI DER 앞부분. 뒤에 X9.63 비압축 점(65바이트)을 붙이면 SPKI 가 된다.
  private static let spkiHeader: [UInt8] = [
    0x30, 0x59, 0x30, 0x13, 0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01,
    0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07, 0x03, 0x42, 0x00,
  ]

  public func definition() -> ModuleDefinition {
    Name("DeviceKey")

    /// 저장된 키의 공개키(SPKI DER, 표준 Base64). 없으면 nil.
    AsyncFunction("getPublicKeyAsync") { () -> String? in
      guard let key = try Self.loadPrivateKey() else { return nil }
      return try Self.spkiBase64(of: key)
    }

    /// 기존 키를 지우고 새 키를 만든 뒤 공개키(SPKI DER, 표준 Base64)를 준다.
    AsyncFunction("createKeyAsync") { () -> String in
      Self.deleteKey()
      let key = try Self.generateKey()
      return try Self.spkiBase64(of: key)
    }

    /// 표준 Base64 로 받은 바이트를 ECDSA SHA-256 으로 서명한다. 결과는 DER 서명의 표준 Base64.
    AsyncFunction("signAsync") { (messageBase64: String) -> String in
      guard let message = Data(base64Encoded: messageBase64) else {
        throw DeviceKeyException("INVALID_MESSAGE")
      }
      guard let key = try Self.loadPrivateKey() else {
        throw DeviceKeyException("KEY_NOT_FOUND")
      }
      var error: Unmanaged<CFError>?
      guard let signature = SecKeyCreateSignature(
        key, .ecdsaSignatureMessageX962SHA256, message as CFData, &error
      ) as Data? else {
        throw DeviceKeyException("SIGN_FAILED", error?.takeRetainedValue())
      }
      return signature.base64EncodedString()
    }

    AsyncFunction("deleteKeyAsync") {
      Self.deleteKey()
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

  private static func generateKey() throws -> SecKey {
    let useEnclave = hasSecureEnclave

    var error: Unmanaged<CFError>?
    guard let access = SecAccessControlCreateWithFlags(
      kCFAllocatorDefault,
      kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
      useEnclave ? .privateKeyUsage : [],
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

  private static func loadPrivateKey() throws -> SecKey? {
    let query: [String: Any] = [
      kSecClass as String: kSecClassKey,
      kSecAttrApplicationTag as String: tag,
      kSecAttrKeyType as String: kSecAttrKeyTypeECSECPrimeRandom,
      kSecReturnRef as String: true,
    ]
    var item: CFTypeRef?
    let status = SecItemCopyMatching(query as CFDictionary, &item)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let item else {
      throw DeviceKeyException("KEY_READ_FAILED")
    }
    return (item as! SecKey)
  }

  private static func deleteKey() {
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
