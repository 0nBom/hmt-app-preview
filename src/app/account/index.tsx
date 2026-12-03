import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius, space } from '@/constants/theme';
import { getDuties } from '@/constants/duties';
import { homeroomOf, logout } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthContext';
import { deletePushToken } from '@/features/notifications/api';
import { isApiConfigured } from '@/lib/api/client';

/** 내 계정: 아이디 · 비밀번호 바꾸기 · 위기 알림 연락처 · 로그아웃 */
export default function AccountScreen() {
  const { loginId, setLoginId, me } = useAuth();
  const [leaving, setLeaving] = useState(false);
  // 새로고침 뒤 아이디는 AuthProvider 가 서버 세션에서 다시 채운다
  const shownId = loginId ?? (isApiConfigured ? '' : '시연 계정');
  // 서버가 내려 준 유효한 직무(겸직이면 모두)와 담임 반
  const homeroom = homeroomOf(me);
  const duties = me ? getDuties(me.duty_codes).map((d) => d.name) : [];

  const signOut = async () => {
    if (leaving) return;
    setLeaving(true);
    // 세션이 살아 있을 때 이 기기의 푸시 토큰부터 지운다. 실패해도 로그아웃은 계속한다.
    await deletePushToken().catch(() => undefined);
    try {
      if (isApiConfigured) await logout();
    } catch {
      // 서버 세션이 이미 끝났어도 앱에서는 로그아웃한다
    }
    setLoginId(null);
    router.replace('/');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.frame}>
        <BackHeader title="내 계정" />
        <View style={styles.body}>
          <View style={styles.card}>
            <Text style={styles.caption}>아이디</Text>
            <Text style={styles.value}>{shownId || ' '}</Text>
          </View>

          {me && (
            <View style={styles.card}>
              <Text style={styles.caption}>직무</Text>
              <Text style={styles.value}>{duties.length ? duties.join(', ') : '승인된 직무가 없어요'}</Text>
              {homeroom && (
                <>
                  <Text style={[styles.caption, styles.gap]}>담임 반</Text>
                  <Text style={styles.value}>
                    {homeroom.grade}학년 {homeroom.classNo}반
                  </Text>
                </>
              )}
            </View>
          )}

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/account/password')}
            style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>비밀번호 바꾸기</Text>
            <ChevronRightIcon />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/account/crisis-contact')}
            style={({ pressed }) => [styles.card, styles.row, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>위기 알림 연락처</Text>
            <ChevronRightIcon />
          </Pressable>

          <Pressable
            accessibilityRole="button"
            onPress={signOut}
            disabled={leaving}
            style={({ pressed }) => [styles.logout, pressed && styles.pressed]}
          >
            <Text style={styles.logoutText}>{leaving ? '로그아웃하는 중…' : '로그아웃'}</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, alignItems: 'center', backgroundColor: colors.bg },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH },
  body: { padding: space.gutter, gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rowLabel: { fontSize: 15, fontWeight: '600' },
  caption: { fontSize: 12, color: colors.ink3 },
  value: { fontSize: 15, fontWeight: '600', marginTop: 2 },
  gap: { marginTop: 10 },
  pressed: { opacity: 0.6 },
  logout: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 16, marginTop: 8 },
  logoutText: { fontSize: 14, fontWeight: '600', color: colors.danger },
});
