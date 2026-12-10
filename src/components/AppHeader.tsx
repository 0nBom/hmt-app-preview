import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, SvgXml } from 'react-native-svg';

import { colors } from '@/constants/theme';
import { useMySchoolLogo, type SchoolLogo } from '@/features/auth/schoolLogo';
import { UserIcon } from './Icons';
import { Logo } from './Logo';

/** 로그인 이후 화면 상단: 로고 + 내 프로필(접속 중 표시, 누르면 내 계정) */
export function AppHeader() {
  return (
    <View style={styles.bar}>
      <Logo height={32} />
      <ProfileBadge />
    </View>
  );
}

const SIZE = 44;
const LOGO_SIZE = 34;

/** 내 프로필: 내 학교 교표(웹과 같은 이미지). 교표가 없거나 못 그리면 기본 사람 아이콘 */
function ProfileBadge() {
  const logo = useMySchoolLogo();
  const [broken, setBroken] = useState<SchoolLogo | null>(null);
  const shown = logo && logo !== broken ? logo : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="내 계정, 접속 중"
      hitSlop={6}
      onPress={() => router.push('/account')}
      style={({ pressed }) => [styles.badge, pressed && styles.pressed]}
    >
      {shown ? (
        <View style={styles.logoFrame}>
          {'svg' in shown ? (
            <SvgXml xml={shown.svg} width={LOGO_SIZE} height={LOGO_SIZE} onError={() => setBroken(shown)} />
          ) : (
            <Image
              source={{ uri: shown.uri }}
              style={styles.logo}
              contentFit="contain"
              onError={() => setBroken(shown)}
            />
          )}
        </View>
      ) : (
        <>
          <Svg width={SIZE} height={SIZE} viewBox="0 0 44 44" style={StyleSheet.absoluteFill}>
            <Circle cx={22} cy={22} r={20.5} fill="#fff" stroke={colors.emblem} strokeWidth={3} />
            <Circle cx={22} cy={22} r={16} fill="none" stroke={colors.emblem} strokeWidth={0.8} strokeDasharray="1.5 1.5" />
          </Svg>
          <UserIcon size={20} color={colors.emblem} />
        </>
      )}
      <View style={styles.dot} />
    </Pressable>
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
  pressed: { opacity: 0.6 },
  logoFrame: {
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colors.line,
  },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE },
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
