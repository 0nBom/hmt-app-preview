import * as ScreenCapture from 'expo-screen-capture';
import { useEffect } from 'react';
import { Platform } from 'react-native';

/**
 * 학생 사진이 보이는 동안 스크린샷·화면 녹화를 막는다.
 * - iOS: 캡처 시 화면이 비어 보이고, 앱 전환기 미리보기는 블러 처리
 * - Android: FLAG_SECURE (앱 전환기 미리보기도 가려짐)
 * 웹 미리보기에서는 막을 방법이 없어 아무것도 하지 않는다.
 */
export function usePreventCapture(key = 'student-photos') {
  useEffect(() => {
    if (Platform.OS === 'web') return;

    ScreenCapture.preventScreenCaptureAsync(key);
    if (Platform.OS === 'ios') ScreenCapture.enableAppSwitcherProtectionAsync(0.8);

    return () => {
      ScreenCapture.allowScreenCaptureAsync(key);
      if (Platform.OS === 'ios') ScreenCapture.disableAppSwitcherProtectionAsync();
    };
  }, [key]);
}
