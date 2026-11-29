import { NativeTabs } from 'expo-router/native-tabs';

import { colors } from '@/constants/theme';
import { useOpenPendingNotification, usePushRegistration } from '@/features/notifications/push';

/**
 * 앱(iOS/Android)용 하단 탭바 — 시스템 네이티브 탭바를 사용한다.
 * iOS: UITabBar(iOS 26+ Liquid Glass), Android: Material 3 하단 내비게이션.
 * 웹 미리보기는 `_layout.web.tsx`의 JS 탭바를 사용한다.
 */
export default function TabsLayout() {
  // 로그인·잠금 해제 뒤 화면이라 여기서 푸시 토큰을 등록하고, 기다리던 알림을 연다
  usePushRegistration();
  useOpenPendingNotification();
  return (
    <NativeTabs
      tintColor={colors.primary}
      iconColor={{ default: colors.ink3, selected: colors.primary }}
      labelStyle={{ color: colors.ink3 }}
    >
      <NativeTabs.Trigger name="home" contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
        <NativeTabs.Trigger.Label>홈</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="record" contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'plus.circle', selected: 'plus.circle.fill' }}
          md="add_circle"
        />
        <NativeTabs.Trigger.Label>기록</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="my-records" contentStyle={{ backgroundColor: colors.bg }}>
        <NativeTabs.Trigger.Icon
          sf={{ default: 'doc.text', selected: 'doc.text.fill' }}
          md="description"
        />
        <NativeTabs.Trigger.Label>내 기록</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
