import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * app.json 위에 빌드별 식별자를 얹는다. 값은 .env.local 이나 EAS 환경 변수로 넣는다(.env.example 참고).
 * 앱 링크(웹 QR 앱 연결)의 associatedDomains 는 app.json 에 있다.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const bundleIdentifier = process.env.HMT_IOS_BUNDLE_ID?.trim() || config.ios?.bundleIdentifier;
  const androidPackage = process.env.HMT_ANDROID_PACKAGE?.trim() || config.android?.package;

  return {
    ...config,
    name: config.name ?? '학생맞춤통합지원',
    slug: config.slug ?? 'hmt-app-preview',
    ios: {
      ...config.ios,
      ...(bundleIdentifier && { bundleIdentifier }),
    },
    android: {
      ...config.android,
      ...(androidPackage && { package: androidPackage }),
    },
  };
};
