import { StyleSheet, Text as RNText, type TextProps } from 'react-native';

import { colors } from '@/constants/theme';

/** 기본 글자색·자간을 맞춘 Text */
export function Text({ style, ...props }: TextProps) {
  return <RNText {...props} style={[styles.base, style]} />;
}

/** 화면 제목 */
export function Title({ style, ...props }: TextProps) {
  return <Text accessibilityRole="header" {...props} style={[styles.title, style]} />;
}

/** 제목 아래 설명 */
export function Description({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.desc, style]} />;
}

const styles = StyleSheet.create({
  base: {
    color: colors.ink,
    letterSpacing: -0.2,
  },
  title: {
    fontSize: 20,
    lineHeight: 29,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginTop: 18,
  },
  desc: {
    fontSize: 13,
    lineHeight: 20,
    color: colors.ink2,
    marginTop: 8,
  },
});
