import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * iOS 네이티브 탭바(UITabBar, iOS 26+ Liquid Glass)는 화면 위에 떠 있어 스크롤 끝 내용을 가린다.
 * 헤더 뒤에 놓인 스크롤 뷰는 자동 여백(contentInsetAdjustmentBehavior)도 받지 못해,
 * 탭 화면 스크롤 내용 아래에 이 값만큼 여백을 직접 둔다.
 * Android 탭바는 화면을 덮지 않고, 탭 화면에 아래 안전 영역도 이미 적용돼 있어 0 이다.
 */
const IOS_TAB_BAR = 64;

export function useTabBarSpace(): number {
  const { bottom } = useSafeAreaInsets();
  return Platform.OS === 'ios' ? bottom + IOS_TAB_BAR : 0;
}
