import { isRunningInExpoGo } from 'expo';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility } from 'expo-notifications';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';

import { registerPushToken } from './api';
import {
  hrefForNotification,
  isUnlocked,
  markLocked,
  markUnlocked,
  setPendingHref,
  takePendingHref,
} from './routes';

/**
 * 원격 푸시는 개발 빌드나 스토어 빌드에서만 된다.
 * Expo Go(Android SDK 53+)와 웹에서는 토큰을 받을 수 없어 건너뛴다.
 */
// expo-notifications 가 Expo Go 를 판별할 때 쓰는 것과 같은 함수를 써야 어긋나지 않는다
const pushSupported = Platform.OS !== 'web' && !isRunningInExpoGo();

/** 백엔드가 보내는 channelId 와 같아야 한다 */
export const CHANNELS = {
  crisis: 'crisis',
  meeting: 'meeting',
} as const;

// 앱을 보고 있을 때도 배너를 띄운다
if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * 알림 채널을 만든다. 만든 채널이 하나라도 있으면 true.
 * Expo Go(Android)는 채널 생성이 네이티브에서 NPE 로 실패하므로, 실패해도 던지지 않고
 * 채널 없이(기본 채널로) 계속 진행한다. 개발 빌드·스토어 빌드에서는 정상 생성된다.
 */
async function ensureChannels(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  const results = await Promise.allSettled([
    Notifications.setNotificationChannelAsync(CHANNELS.crisis, {
      name: '위기 알림',
      description: '학생 위기 신호 알림',
      importance: AndroidImportance.MAX,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    }),
    Notifications.setNotificationChannelAsync(CHANNELS.meeting, {
      name: '회의 소집',
      description: '회의 소집·변경·취소 알림',
      importance: AndroidImportance.DEFAULT,
      lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    }),
  ]);
  const failed = results.filter((r) => r.status === 'rejected');
  if (failed.length && !isRunningInExpoGo()) {
    console.warn('[push] 알림 채널 생성 실패', (failed[0] as PromiseRejectedResult).reason);
  }
  return failed.length < results.length;
}

function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/** 권한 요청 → Expo 푸시 토큰 발급 → 서버 등록. 안 되는 환경이면 null */
async function registerForPush(): Promise<string | null> {
  // 채널을 먼저 만들어야 Android 13+ 에서 권한 창이 뜬다
  await ensureChannels();
  // 실기기만 토큰을 받는다. 단 개발 중에는 Google Play 가 든 Android 에뮬레이터도 FCM 을 받을 수 있어 허용한다.
  const emulatorOk = __DEV__ && Platform.OS === 'android';
  if (!pushSupported || (!Device.isDevice && !emulatorOk)) return null;

  const id = projectId();
  if (!id) {
    console.warn('[push] app.json 에 extra.eas.projectId 가 없어 푸시 토큰을 받지 않아요. eas init 이 필요해요.');
    return null;
  }

  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return null;

  const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: id });
  // 개발 중 https://expo.dev/notifications 에서 직접 보내 볼 때 쓴다
  if (__DEV__) console.log('[push] Expo 푸시 토큰:', token);
  await registerPushToken(token, Platform.OS === 'ios' ? 'IOS' : 'ANDROID');
  return token;
}

/**
 * 잠금 해제 뒤 화면(탭)에서 한 번 부른다. 토큰이 바뀌면 다시 등록한다.
 * 아직 등록하지 못했으면(권한 꺼짐, 네트워크 오류) 앱으로 돌아올 때 권한을 확인해 다시 등록한다.
 * 실패해도 앱 사용은 막지 않는다.
 */
export function usePushRegistration() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let registered = false;
    let running = 0;
    const register = async () => {
      running += 1;
      try {
        registered = (await registerForPush()) !== null;
      } catch (e) {
        registered = false;
        console.warn('[push] 등록 실패', e);
      } finally {
        running -= 1;
      }
    };
    void register();
    if (!pushSupported) return;
    // 설정에서 알림을 켜고 돌아온 경우. 권한이 있을 때만 등록해 여기서 권한 창을 띄우지 않는다.
    const appState = AppState.addEventListener('change', async (state) => {
      if (state !== 'active' || registered || running > 0) return;
      const permission = await Notifications.getPermissionsAsync().catch(() => null);
      if (permission?.status !== 'granted' || !isUnlocked() || registered || running > 0) return;
      void register();
    });
    // 토큰을 받아 오는 것만으로도 이 리스너가 같은 토큰으로 다시 불린다.
    // 그때마다 다시 등록하면 끝없이 반복되며 서버가 429로 막으므로, 실제로 바뀐 토큰에만 반응한다.
    let lastDeviceToken: string | null = null;
    const sub = Notifications.addPushTokenListener(({ data }) => {
      const next = typeof data === 'string' ? data : JSON.stringify(data);
      if (next === lastDeviceToken) return;
      lastDeviceToken = next;
      void register();
    });
    return () => {
      appState.remove();
      sub.remove();
    };
  }, []);
}

/**
 * 탭 화면에서 부른다. 로그인을 마친 뒤에만 탭에 들어오므로
 * 여기서부터 알림을 바로 열고, 그 전에 누른 알림이 있으면 홈 위에 연다.
 * 로그아웃 등으로 탭을 벗어나면 다시 기다리는 상태로 돌린다.
 */
export function useOpenPendingNotification() {
  useEffect(() => {
    markUnlocked();
    const next = takePendingHref();
    if (next) router.push(next);
    return markLocked;
  }, []);
}

export type NotificationKind = 'crisis_alert' | 'meeting_convocation';

/**
 * 앱을 보고 있는 중에 해당 종류의 알림이 오면 onReceive 를 부른다.
 * 목록·홈 카드가 새 알림을 바로 반영하도록 reload 를 넘긴다.
 */
export function useReloadOnNotification(kind: NotificationKind, onReceive: () => void) {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationReceivedListener((n) => {
      const data = n.request.content.data as { type?: unknown } | undefined;
      if (data?.type === kind) onReceive();
    });
    return () => sub.remove();
  }, [kind, onReceive]);
}

export type PushPermission = 'granted' | 'denied' | 'undetermined' | 'unsupported';

/**
 * 알림 권한 상태. 설정 앱에서 바꾸고 돌아올 수 있으므로 앱이 다시 활성화될 때마다 확인한다.
 */
export function usePushPermission(): PushPermission {
  const [status, setStatus] = useState<PushPermission>(
    Platform.OS === 'web' ? 'unsupported' : 'undetermined',
  );
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    const check = () =>
      Notifications.getPermissionsAsync()
        .then((p) => {
          if (alive) setStatus(p.status as PushPermission);
        })
        .catch(() => undefined);
    check();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') check();
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return status;
}

/**
 * 개발용: 서버 없이 기기 안에서 알림을 띄워 표시·탭 이동을 확인한다.
 * Expo Go 에서도 동작한다(원격 푸시만 안 됨).
 */
export async function sendTestNotification(kind: NotificationKind) {
  const hasChannels = await ensureChannels();
  let { status } = await Notifications.getPermissionsAsync();
  if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
  if (status !== 'granted') return;
  const crisis = kind === 'crisis_alert';
  await Notifications.scheduleNotificationAsync({
    content: {
      title: crisis ? '위기 신호가 접수됐어요' : '회의 소집이 있어요',
      body: crisis ? '눌러서 확인해 주세요.' : '일시와 장소를 확인해 주세요.',
      data: { type: kind },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 3,
      // 채널을 못 만든 환경(Expo Go)에서는 기본 채널로 보낸다
      ...(hasChannels && { channelId: crisis ? CHANNELS.crisis : CHANNELS.meeting }),
    },
  });
}

function open(response: Notifications.NotificationResponse) {
  if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
  const href = hrefForNotification(response.notification.request.content.data);
  if (!href) return;
  if (isUnlocked()) router.push(href);
  else setPendingHref(href); // 로그인을 마치고 탭 화면에 들어오면 연다
}

/**
 * 알림을 눌렀을 때 해당 화면으로 보낸다. 루트 레이아웃에서 한 번 부른다.
 * 앱이 꺼진 상태에서 알림으로 열린 경우(마지막 응답)도 처리한다.
 */
export function useNotificationRouting() {
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const last = Notifications.getLastNotificationResponse();
    if (last) {
      open(last);
      Notifications.clearLastNotificationResponse();
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    return () => sub.remove();
  }, []);
}
