import AuthenticationServices
import ExpoModulesCore
import Foundation
import UIKit

/// 패스키 확인 (WebAuthn get). 교육청 관리자처럼 앱 기기 등록 대상이 아닌 계정이
/// 비밀번호 다음 단계(next=PASSKEY)에서 쓴다.
///
/// iCloud 키체인 등에 저장된 패스키로 서명한다. 앱의 associatedDomains 에 webcredentials:<RP ID> 가 있고
/// RP ID 도메인의 apple-app-site-association 에 webcredentials.apps 로 이 앱이 올라가 있어야 시스템이 창을 띄운다.
///
/// 오류 code 는 ERR_PASSKEY_<이름>: CANCELLED · NO_CREDENTIAL · UNAVAILABLE · INVALID_REQUEST · FAILED
public class PasskeyModule: Module {
  /// 진행 중인 확인. 시스템 창이 끝날 때까지 delegate 를 붙잡아 둔다.
  private var pending: PasskeyRequest?

  public func definition() -> ModuleDefinition {
    Name("Passkey")

    /// 이 기기에서 패스키를 쓸 수 있는지. 최소 지원 버전(iOS 16.4)이 이미 패스키를 지원한다.
    AsyncFunction("isAvailableAsync") { () -> Bool in
      true
    }

    /// 서버가 준 PublicKeyCredentialRequestOptions(JSON 문자열)로 패스키를 확인하고
    /// 서버에 보낼 credential(JSON 문자열, base64url)을 돌려준다.
    AsyncFunction("getAsync") { [weak self] (requestJson: String, promise: Promise) in
      guard
        let data = requestJson.data(using: .utf8),
        let options = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
        let rpId = options["rpId"] as? String,
        let challengeText = options["challenge"] as? String,
        let challenge = Data(base64URL: challengeText)
      else {
        promise.reject(PasskeyException("INVALID_REQUEST"))
        return
      }
      let provider = ASAuthorizationPlatformPublicKeyCredentialProvider(relyingPartyIdentifier: rpId)
      let request = provider.createCredentialAssertionRequest(challenge: challenge)
      request.userVerificationPreference = .required
      let allowed = (options["allowCredentials"] as? [[String: Any]] ?? []).compactMap { item -> Data? in
        (item["id"] as? String).flatMap { Data(base64URL: $0) }
      }
      if !allowed.isEmpty {
        request.allowedCredentials = allowed.map {
          ASAuthorizationPlatformPublicKeyCredentialDescriptor(credentialID: $0)
        }
      }
      let pendingRequest = PasskeyRequest(promise: promise) { [weak self] in self?.pending = nil }
      self?.pending = pendingRequest
      pendingRequest.start(request)
    }.runOnQueue(.main)
  }
}

final class PasskeyRequest: NSObject, ASAuthorizationControllerDelegate,
  ASAuthorizationControllerPresentationContextProviding
{
  private let promise: Promise
  private let done: () -> Void

  init(promise: Promise, done: @escaping () -> Void) {
    self.promise = promise
    self.done = done
  }

  func start(_ request: ASAuthorizationRequest) {
    let controller = ASAuthorizationController(authorizationRequests: [request])
    controller.delegate = self
    controller.presentationContextProvider = self
    controller.performRequests()
  }

  func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
    let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
    return scenes.flatMap { $0.windows }.first { $0.isKeyWindow } ?? ASPresentationAnchor()
  }

  func authorizationController(
    controller: ASAuthorizationController, didCompleteWithAuthorization authorization: ASAuthorization
  ) {
    defer { done() }
    guard
      let assertion = authorization.credential as? ASAuthorizationPlatformPublicKeyCredentialAssertion
    else {
      promise.reject(PasskeyException("FAILED"))
      return
    }
    let id = assertion.credentialID.base64URLEncoded()
    var response: [String: Any] = [
      "clientDataJSON": assertion.rawClientDataJSON.base64URLEncoded(),
      "authenticatorData": assertion.rawAuthenticatorData.base64URLEncoded(),
      "signature": assertion.signature.base64URLEncoded(),
    ]
    if let user = assertion.userID, !user.isEmpty {
      response["userHandle"] = user.base64URLEncoded()
    }
    let credential: [String: Any] = [
      "id": id,
      "rawId": id,
      "type": "public-key",
      "authenticatorAttachment": "platform",
      "clientExtensionResults": [String: Any](),
      "response": response,
    ]
    guard
      let data = try? JSONSerialization.data(withJSONObject: credential),
      let text = String(data: data, encoding: .utf8)
    else {
      promise.reject(PasskeyException("FAILED"))
      return
    }
    promise.resolve(text)
  }

  func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
    defer { done() }
    let code: String
    switch (error as? ASAuthorizationError)?.code {
    case .canceled?: code = "CANCELLED"
    case .notInteractive?: code = "NO_CREDENTIAL"
    default: code = "FAILED"
    }
    promise.reject(PasskeyException(code, error.localizedDescription))
  }
}

final class PasskeyException: Exception, @unchecked Sendable {
  private let errorName: String
  private let detail: String?

  init(_ errorName: String, _ detail: String? = nil) {
    self.errorName = errorName
    self.detail = detail
    super.init()
  }

  override var reason: String {
    detail.map { "Passkey error: \(errorName) (\($0))" } ?? "Passkey error: \(errorName)"
  }

  override var code: String {
    "ERR_PASSKEY_\(errorName)"
  }
}

private extension Data {
  init?(base64URL text: String) {
    var base64 = text.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    base64 += String(repeating: "=", count: (4 - base64.count % 4) % 4)
    self.init(base64Encoded: base64)
  }

  func base64URLEncoded() -> String {
    base64EncodedString()
      .replacingOccurrences(of: "+", with: "-")
      .replacingOccurrences(of: "/", with: "_")
      .replacingOccurrences(of: "=", with: "")
  }
}
