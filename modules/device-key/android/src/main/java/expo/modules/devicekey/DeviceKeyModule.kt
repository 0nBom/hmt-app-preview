package expo.modules.devicekey

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.security.KeyPairGenerator
import java.security.KeyStore
import java.security.PrivateKey
import java.security.Signature
import java.security.spec.ECGenParameterSpec

/**
 * 앱 기기 키 (hmt-device-key-v1).
 * AndroidKeyStore 의 P-256 서명 키 하나를 이 기기에만 보관한다. Attestation challenge 는 쓰지 않는다.
 */
class DeviceKeyModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("DeviceKey")

    /** 저장된 키의 공개키(SPKI DER, 표준 Base64). 없으면 null. */
    AsyncFunction("getPublicKeyAsync") {
      val cert = keyStore().getCertificate(ALIAS) ?: return@AsyncFunction null
      encode(cert.publicKey.encoded)
    }

    /** 기존 키를 지우고 새 키를 만든 뒤 공개키(SPKI DER, 표준 Base64)를 준다. */
    AsyncFunction("createKeyAsync") {
      deleteKey()
      val generator = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, PROVIDER)
      generator.initialize(
        KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
          .setAlgorithmParameterSpec(ECGenParameterSpec("secp256r1"))
          .setDigests(KeyProperties.DIGEST_SHA256)
          .build()
      )
      encode(generator.generateKeyPair().public.encoded)
    }

    /** 표준 Base64 로 받은 바이트를 SHA256withECDSA 로 서명한다. 결과는 DER 서명의 표준 Base64. */
    AsyncFunction("signAsync") { messageBase64: String ->
      val message = try {
        Base64.decode(messageBase64, Base64.DEFAULT)
      } catch (e: IllegalArgumentException) {
        throw DeviceKeyException("INVALID_MESSAGE", e)
      }
      val key = keyStore().getKey(ALIAS, null) as? PrivateKey
        ?: throw DeviceKeyException("KEY_NOT_FOUND")
      val signer = Signature.getInstance("SHA256withECDSA")
      signer.initSign(key)
      signer.update(message)
      encode(signer.sign())
    }

    AsyncFunction("deleteKeyAsync") {
      deleteKey()
    }
  }

  private fun keyStore(): KeyStore = KeyStore.getInstance(PROVIDER).apply { load(null) }

  private fun deleteKey() {
    val store = keyStore()
    if (store.containsAlias(ALIAS)) store.deleteEntry(ALIAS)
  }

  private fun encode(bytes: ByteArray): String = Base64.encodeToString(bytes, Base64.NO_WRAP)

  private companion object {
    const val PROVIDER = "AndroidKeyStore"
    const val ALIAS = "kr.hmt.app.device-key.v1"
  }
}

private class DeviceKeyException(code: String, cause: Throwable? = null) :
  CodedException("ERR_DEVICE_KEY_$code", "Device key error: $code", cause)
