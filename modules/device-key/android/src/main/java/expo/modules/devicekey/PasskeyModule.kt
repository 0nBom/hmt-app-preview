package expo.modules.devicekey

import android.os.Build
import android.os.CancellationSignal
import androidx.core.content.ContextCompat
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.NoCredentialException
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * 패스키 확인 (WebAuthn get). 교육청 관리자처럼 앱 기기 등록 대상이 아닌 계정이
 * 비밀번호 다음 단계(next=PASSKEY)에서 쓴다.
 *
 * Credential Manager 가 Google 비밀번호 관리자 등에 저장된 패스키로 서명한다.
 * 서버 RP ID(hmt.kro.kr)의 assetlinks.json 에 이 앱 서명값과 get_login_creds 가 있어야 하고,
 * 서버 webauthn_origins 에 android:apk-key-hash 가 있어야 검증된다.
 *
 * 오류 code 는 ERR_PASSKEY_<이름>: CANCELLED · NO_CREDENTIAL · UNAVAILABLE · NO_ACTIVITY · FAILED
 */
class PasskeyModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("Passkey")

    /** 이 기기에서 패스키를 쓸 수 있는지. Android 9(API 28) 이상 */
    AsyncFunction("isAvailableAsync") {
      Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
    }

    /**
     * 서버가 준 PublicKeyCredentialRequestOptions(JSON 문자열)로 패스키를 확인하고
     * 서버에 보낼 credential(JSON 문자열, base64url)을 돌려준다.
     */
    AsyncFunction("getAsync") { requestJson: String, promise: Promise ->
      try {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) throw PasskeyException("UNAVAILABLE")
        val activity = appContext.currentActivity ?: throw PasskeyException("NO_ACTIVITY")
        val request = GetCredentialRequest(listOf(GetPublicKeyCredentialOption(requestJson)))
        CredentialManager.create(activity).getCredentialAsync(
          activity,
          request,
          CancellationSignal(),
          ContextCompat.getMainExecutor(activity),
          object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
            override fun onResult(result: GetCredentialResponse) {
              val credential = result.credential as? PublicKeyCredential
              if (credential == null) {
                promise.reject(PasskeyException("FAILED"))
                return
              }
              promise.resolve(credential.authenticationResponseJson)
            }

            override fun onError(e: GetCredentialException) {
              val code = when (e) {
                is GetCredentialCancellationException -> "CANCELLED"
                is NoCredentialException -> "NO_CREDENTIAL"
                else -> "FAILED"
              }
              promise.reject(PasskeyException(code, e))
            }
          },
        )
      } catch (e: CodedException) {
        promise.reject(e)
      } catch (e: Exception) {
        promise.reject(PasskeyException("FAILED", e))
      }
    }.runOnQueue(Queues.MAIN)
  }
}

private class PasskeyException(code: String, cause: Throwable? = null) :
  CodedException("ERR_PASSKEY_$code", "Passkey error: $code", cause)
