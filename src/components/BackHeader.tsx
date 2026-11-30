import { Image } from 'expo-image';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors } from '@/constants/theme';
import { Text } from './Text';

const BACK = require('../../assets/icons/back.svg');

type Props = {
  title: string;
  subtitle?: string;
  right?: ReactNode;
  /** 탭 첫 화면처럼 돌아갈 곳이 없으면 false */
  showBack?: boolean;
};

/** 뒤로가기 + 제목(+ 보조 문구) 상단 바 */
export function BackHeader({ title, subtitle, right, showBack = true }: Props) {
  return (
    <View style={[styles.bar, !showBack && styles.barNoBack]}>
      {showBack && (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="뒤로"
        hitSlop={12}
        onPress={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Image source={BACK} style={styles.icon} />
      </Pressable>
      )}
      <View style={[styles.titles, !showBack && styles.titlesNoBack]}>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    height: 57,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 19,
    paddingRight: 19,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  barNoBack: { paddingLeft: 20 },
  titlesNoBack: { marginLeft: 0 },
  back: { width: 22, height: 22 },
  icon: { width: 22, height: 22 },
  pressed: { opacity: 0.5 },
  titles: { flex: 1, marginLeft: 19 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  subtitle: { fontSize: 12, lineHeight: 17, color: colors.ink2 },
});
