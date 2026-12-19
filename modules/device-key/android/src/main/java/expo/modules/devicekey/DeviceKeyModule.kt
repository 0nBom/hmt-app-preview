package expo.modules.devicekey

import android.os.Build
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyInfo
import android.security.keystore.KeyPermanentlyInvalidatedException
import android.security.keystore.KeyProperties
import android.util.Base64
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_STRONG
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/** 생체인증 창에 보이는 글자 */
class PromptOptions : Record {
  @Field val title: String = "학맞통 로그인"
  @Field val subtitle: String? = null
  @Field val cancel: String = "취소"
}

/**
 * 앱 기기 키 (hmt-device-key-v1).
 * AndroidKeyStore 의 P-256 서명 키를 이 기기에만 보관한다. Attestation challenge 는 쓰지 않는다.
 *
 * alias 를 비우면 처음부터 쓰던 기본 키다. 생체인증 키는 alias 를 붙여 따로 만든다
 * (키 교체 중에는 기존 키와 새 키가 함께 있어야 해서 이름을 나눈다).
 * 생체인증 키는 쓸 때마다 강한 생체인증(BIOMETRIC_STRONG)을 거쳐야 서명할 수 있고,
 * 지문·얼굴이 새로 등록되면 영구히 못 쓰게 된다(KEY_INVALIDATED).
 */
class DeviceKeyModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DeviceKey")

    /** 저장된 키의 공개키(SPKI DER, 표준 Base64). 없으면 null. */
    AsyncFunction("getPublicKeyAsync") { alias: String? ->
      val cert = keyStore().getCertificate(aliasOf(alias)) ?: return@AsyncFunction null
      encode(cert.publicKey.encoded)
    }

    /** 기존 키를 지우고 새 키를 만든 뒤 공개키(SPKI DER, 표준 Base64)를 준다. biometric 이면 쓸 때마다 생체인증. */
    AsyncFunction("createKeyAsync") { alias: String?, biometric: Boolean? ->
      val name = aliasOf(alias)
      val builder = KeyGenParameterSpec.Builder(name, KeyProperties.PURPOSE_SIGN)
        .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
        .setDigests(KeyProperties.DIGEST_SHA256)
      if (biometric == true) {
        if (biometricStatus() != "AVAILABLE") throw DeviceKeyException("BIOMETRIC_UNAVAILABLE")
        builder.setUserAuthenticationRequired(true).setInvalidatedByBiometricEnrollment(true)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
          builder.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
        } else {
          @Suppress("DEPRECATION")
          builder.setUserAuthenticationValidityDurationSeconds(-1)
        }
      }
      deleteKey(name)
      val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER)
      generator.initialize(builder.build())
      encode(generator.generateKeyPair().public.encoded)
    }

    /** 이 키가 쓸 때마다 생체인증을 요구하는지. 키가 없으면 false. */
    AsyncFunction("isBiometricKeyAsync") { alias: String? ->
      val key = keyStore().getKey(aliasOf(alias), null) as? PrivateKey ?: return@AsyncFunction false
      requiresAuth(key)
    }

    /** 강한 생체인증을 쓸 수 있는지: AVAILABLE · NONE_ENROLLED(등록된 지문·얼굴 없음) · UNAVAILABLE */
    AsyncFunction("biometricStatusAsync") {
      biometricStatus()
    }

    /**
     * 표준 Base64 로 받은 바이트를 SHA256withECDSA 로 서명한다. 결과는 DER 서명의 표준 Base64.
     * 생체인증 키면 생체인증 창을 띄우고, 통과해야 서명한다.
     * 오류: CANCELLED(사용자 취소) · LOCKOUT(시도 초과) · KEY_INVALIDATED(생체정보 변경) · KEY_NOT_FOUND
     */
    AsyncFunction("signAsync") { messageBase64: String, alias: String?, prompt: PromptOptions?, promise: Promise ->
      try {
        val message = try {
          Base64.decode(messageBase64, Base64.DEFAULT)
        } catch (e: IllegalArgumentException) {
          throw DeviceKeyException("INVALID_MESSAGE", e)
        }
        val key = keyStore().getKey(aliasOf(alias), null) as? PrivateKey
          ?: throw DeviceKeyException("KEY_NOT_FOUND")
        val signer = Signature.getInstance("SHA256withECDSA")
        try {
          signer.initSign(key)
        } catch (e: KeyPermanentlyInvalidatedException) {
          throw DeviceKeyException("KEY_INVALIDATED", e)
        }
        if (!requiresAuth(key)) {
          signer.update(message)
          promise.resolve(encode(signer.sign()))
          return@AsyncFunction
        }
        showPrompt(prompt ?: PromptOptions(), promise, BiometricPrompt.CryptoObject(signer)) { result ->
          val authorized = result.cryptoObject?.signature
          if (authorized == null) {
            promise.reject(DeviceKeyException("SIGN_FAILED"))
            return@showPrompt
          }
          try {
            authorized.update(message)
            promise.resolve(encode(authorized.sign()))
          } catch (e: Exception) {
            promise.reject(DeviceKeyException("SIGN_FAILED", e))
          }
        }
      } catch (e: CodedException) {
        promise.reject(e)
      } catch (e: Exception) {
        promise.reject(DeviceKeyException("SIGN_FAILED", e))
      }
    }.runOnQueue(Queues.MAIN)

    /**
     * 키 없이 지문·얼굴만 확인한다(앱 잠금 풀기). 통과하면 끝나고, 아니면 오류.
     * 오류: CANCELLED · LOCKOUT · BIOMETRIC_UNAVAILABLE · BIOMETRIC_FAILED
     */
    AsyncFunction("authenticateAsync") { prompt: PromptOptions?, promise: Promise ->
      try {
        showPrompt(prompt ?: PromptOptions(), promise, null) { promise.resolve(null) }
      } catch (e: CodedException) {
        promise.reject(e)
      } catch (e: Exception) {
        promise.reject(DeviceKeyException("BIOMETRIC_FAILED", e))
      }
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("deleteKeyAsync") { alias: String? ->
      deleteKey(aliasOf(alias))
    }
  }

  /** 생체인증 창을 띄운다. crypto 를 주면 그 서명 객체를 풀어 준다. 실패는 promise 를 거절한다. */
  private fun showPrompt(
    options: PromptOptions,
    promise: Promise,
    crypto: BiometricPrompt.CryptoObject?,
    onSuccess: (BiometricPrompt.AuthenticationResult) -> Unit,
  ) {
    val activity = appContext.currentActivity as? FragmentActivity
      ?: throw DeviceKeyException("NO_ACTIVITY")
    val callback = object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
        onSuccess(result)
      }

      override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
        val code = when (errorCode) {
          BiometricPrompt.ERROR_USER_CANCELED,
          BiometricPrompt.ERROR_NEGATIVE_BUTTON,
          BiometricPrompt.ERROR_CANCELED -> "CANCELLED"
          BiometricPrompt.ERROR_LOCKOUT,
          BiometricPrompt.ERROR_LOCKOUT_PERMANENT -> "LOCKOUT"
          BiometricPrompt.ERROR_NO_BIOMETRICS,
          BiometricPrompt.ERROR_HW_NOT_PRESENT,
          BiometricPrompt.ERROR_HW_UNAVAILABLE -> "BIOMETRIC_UNAVAILABLE"
          else -> "BIOMETRIC_FAILED"
        }
        promise.reject(DeviceKeyException(code))
      }
      // 한 번 틀린 것(onAuthenticationFailed)은 창이 그대로 다시 받으니 기다린다
    }
    val info = BiometricPrompt.PromptInfo.Builder()
      .setTitle(options.title)
      .apply { options.subtitle?.let { setSubtitle(it) } }
      .setNegativeButtonText(options.cancel)
      .setAllowedAuthenticators(BIOMETRIC_STRONG)
      .setConfirmationRequired(false)
      .build()
    val biometricPrompt = BiometricPrompt(activity, ContextCompat.getMainExecutor(activity), callback)
    if (crypto != null) biometricPrompt.authenticate(info, crypto) else biometricPrompt.authenticate(info)
  }

  private fun requiresAuth(key: PrivateKey): Boolean =
    try {
      val info = KeyFactory.getInstance(key.algorithm, PROVIDER).getKeySpec(key, KeyInfo::class.java)
      info.isUserAuthenticationRequired
    } catch (e: Exception) {
      false
    }

  private fun biometricStatus(): String {
    val context = appContext.reactContext ?: return "UNAVAILABLE"
    return when (BiometricManager.from(context).canAuthenticate(BIOMETRIC_STRONG)) {
      BiometricManager.BIOMETRIC_SUCCESS -> "AVAILABLE"
      BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED -> "NONE_ENROLLED"
      else -> "UNAVAILABLE"
    }
  }

  private fun keyStore(): KeyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }

  private fun deleteKey(name: String) {
    val store = keyStore()
    if (store.containsAlias(name)) store.deleteEntry(name)
  }

  private fun encode(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)

  private companion object {
    const val PROVIDER = "AndroidKeyStore"
    const val ALIAS = "kr.hmt.app.device-key.v1"
    val SUFFIX = Regex("^[a-z0-9-]{1,16}$")

    fun aliasOf(alias: String?): String {
      if (alias.isNullOrEmpty()) return ALIAS
      if (!SUFFIX.matches(alias)) throw DeviceKeyException("INVALID_ALIAS")
      return "$ALIAS.$alias"
    }
  }
}

private class DeviceKeyException(code: String, cause: Throwable? = null) :
  CodedException("ERR_DEVICE_KEY_$code", "Device key error: $code", cause)
