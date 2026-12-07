import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json 위에 앱 패스키 설정을 얹는다. 값은 .env.local 이나 EAS 환경 변수로 넣는다(.env.example 참고).
 *
 * 패스키는 서버의 rpId(HMT_RP_ID) 도메인에 묶인다. 앱이 그 도메인의 공식 앱임을 OS 가 확인해야 패스키를 쓸 수 있다.
 * - iOS: associatedDomains `webcredentials:<도메인>` + 서버의 /.well-known/apple-app-site-association
 * - Android: 앱 설정은 없고 서버의 /.well-known/assetlinks.json (get_login_creds) 만 있으면 된다
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const domain = process.env.HMT_PASSKEY_DOMAIN?.trim();
  // 개발 중에는 Apple CDN 캐시를 건너뛰고 도메인에서 바로 AASA 를 읽게 한다(기기 설정 > 개발자 > Associated Domains Development 필요)
  const devMode = process.env.HMT_PASSKEY_DEV_MODE === '1';
  const bundleIdentifier = process.env.HMT_IOS_BUNDLE_ID?.trim() || config.ios?.bundleIdentifier;
  const androidPackage = process.env.HMT_ANDROID_PACKAGE?.trim() || config.android?.package;

  return {
    ...config,
    name: config.name ?? '학생맞춤통합지원',
    slug: config.slug ?? 'hmt-app-preview',
    ios: {
      ...config.ios,
      ...(bundleIdentifier && { bundleIdentifier }),
      // app.json 의 applinks(웹 QR 앱 연결)는 남기고 패스키 도메인을 더한다
      ...(domain && {
        associatedDomains: [
          ...(config.ios?.associatedDomains ?? []),
          `webcredentials:${domain}${devMode ? '?mode=developer' : ''}`,
        ],
      }),
    },
    android: {
      ...config.android,
      ...(androidPackage && { package: androidPackage }),
    },
  };
};
