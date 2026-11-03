import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { colors, MAX_APP_WIDTH, space } from '@/constants/theme';
import { Logo } from './Logo';
import { ProgressHeader } from './ProgressHeader';

type Props = {
  children: ReactNode;
  footer?: ReactNode;
  /** 직무 신청 단계 진행 표시: [현재 단계, 라벨] */
  progress?: { step: 1 | 2 | 3; label: string };
  background?: string;
};

/** 상단 로고 + (진행 바) + 본문 + 하단 고정 버튼 영역 */
export function Screen({ children, footer, progress, background = colors.bg }: Props) {
  return (
    <View style={[styles.outer, { backgroundColor: background }]}>
      <SafeAreaView style={styles.frame} edges={['top', 'bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.top}>
            <Logo />
          </View>
          {progress && <ProgressHeader step={progress.step} label={progress.label} />}
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </ScrollView>
          {footer && <View style={styles.footer}>{footer}</View>}
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  outer: {
    flex: 1,
    alignItems: 'center',
  },
  frame: {
    flex: 1,
    width: '100%',
    maxWidth: MAX_APP_WIDTH,
  },
  flex: { flex: 1 },
  top: {
    paddingHorizontal: 16,
    paddingTop: 12,
    height: 46,
    justifyContent: 'center',
  },
  body: {
    flexGrow: 1,
    paddingHorizontal: space.gutter,
    paddingBottom: 24,
  },
  footer: {
    paddingHorizontal: space.gutter,
    paddingTop: 12,
    paddingBottom: 16,
    gap: 12,
  },
});
