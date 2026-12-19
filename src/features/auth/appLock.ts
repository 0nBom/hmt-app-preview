import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';

import { isUnlocked, markLocked } from '@/features/notifications/routes';
import { appLockEnabled, deviceLoginId } from './deviceKey';

/** 백그라운드에 이만큼 넘게 있다 돌아오면 다시 지문·얼굴로 확인한다 */
const LOCK_AFTER_MS = 60_000;

/**
 * 앱 잠금. 지문·얼굴 로그인이나 앱 잠금을 켠 휴대폰은 앱을 내렸다가 1분 넘게 지나 돌아오면 로그인 화면으로 보내
 * 지문·얼굴부터 다시 확인하게 한다(로그인 화면이 기기 키 서명으로 새 세션을 받는다).
 * 앱을 새로 켤 때는 로그인 화면(useSignIn)이 같은 확인을 한다.
 * 지문·얼굴 창이 떠 있는 동안은 inactive 라서 background 로 간 시각만 잰다.
 */
export function useAppLock() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let hiddenAt: number | null = null;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'background') {
        hiddenAt ??= Date.now();
        return;
      }
      if (next !== 'active' || hiddenAt == null) return;
      const away = Date.now() - hiddenAt;
      hiddenAt = null;
      if (away < LOCK_AFTER_MS || !isUnlocked()) return;
      Promise.all([deviceLoginId(), appLockEnabled()]).then(
        ([loginId, locked]) => {
          if ((!loginId && !locked) || !isUnlocked()) return;
          markLocked();
          // 탭 위에 쌓인 화면까지 모두 닫아 뒤로 가기로 돌아갈 수 없게 한다
          if (router.canDismiss()) router.dismissAll();
          router.replace('/login');
        },
        () => {},
      );
    });
    return () => sub.remove();
  }, []);
}
