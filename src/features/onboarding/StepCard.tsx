import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { CheckIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

export type StepStatus = 'done' | 'active' | 'todo';

type Props = {
  index: number;
  title: string;
  subtitle: string;
  status: StepStatus;
  /** 활성 단계 아래 펼쳐지는 영역 (QR 스캐너 등) */
  children?: ReactNode;
};

export function StepCard({ index, title, subtitle, status, children }: Props) {
  return (
    <View style={[styles.card, styles[status]]}>
      <View style={styles.row}>
        <View style={[styles.num, numStyles[status]]}>
          {status === 'done' ? (
            <CheckIcon size={14} />
          ) : (
            <Text style={[styles.numText, status === 'active' && styles.numTextActive]}>{index}</Text>
          )}
        </View>
        <View style={styles.texts}>
          <Text style={[styles.title, status === 'todo' && styles.titleTodo]}>{title}</Text>
          <Text style={[styles.sub, status === 'todo' && styles.subTodo]}>{subtitle}</Text>
        </View>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.lg,
    padding: 12,
    paddingVertical: 14,
  },
  done: {},
  active: {
    borderWidth: 2,
    borderColor: colors.blue,
    padding: 11,
    paddingVertical: 13,
  },
  todo: {
    backgroundColor: 'rgba(255,255,255,0.5)',
  },
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  num: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  numText: { fontSize: 12, fontWeight: '700', color: colors.ink4 },
  numTextActive: { color: '#fff' },
  texts: { flex: 1 },
  title: { fontSize: 14, fontWeight: '700', lineHeight: 24 },
  titleTodo: { color: colors.ink3 },
  sub: { fontSize: 12, lineHeight: 18, color: colors.ink3 },
  subTodo: { color: colors.ink4 },
});

const numStyles = StyleSheet.create({
  done: { backgroundColor: colors.primary },
  active: { backgroundColor: colors.blue },
  todo: { backgroundColor: '#EEF1F0' },
});
