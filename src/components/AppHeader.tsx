import { StyleSheet, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';

import { colors } from '@/constants/theme';
import { UserIcon } from './Icons';
import { Logo } from './Logo';

/** 로그인 이후 화면 상단: 로고 + 내 프로필(접속 중 표시) */
export function AppHeader() {
  return (
    <View style={styles.bar}>
      <Logo height={32} />
      <ProfileBadge />
    </View>
  );
}

const SIZE = 44;

// TODO: 학교 엠블럼 이미지 에셋을 받으면 Image 로 교체
function ProfileBadge() {
  return (
    <View accessible accessibilityLabel="내 프로필, 접속 중" style={styles.badge}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 44 44" style={StyleSheet.absoluteFill}>
        <Circle cx={22} cy={22} r={20.5} fill="#fff" stroke={colors.emblem} strokeWidth={3} />
        <Circle cx={22} cy={22} r={16} fill="none" stroke={colors.emblem} strokeWidth={0.8} strokeDasharray="1.5 1.5" />
      </Svg>
      <UserIcon size={20} color={colors.emblem} />
      <View style={styles.dot} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 74,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  badge: { width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' },
  dot: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.online,
    borderWidth: 2,
    borderColor: '#fff',
  },
});
