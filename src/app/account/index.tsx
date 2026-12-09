import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { ChevronRightIcon } from '@/components/Icons';
import { Text } from '@/components/Text';
import { colors, MAX_APP_WIDTH, radius, space } from '@/constants/theme';
import { getDuties } from '@/constants/duties';
import { homeroomOf, logout } from '@/features/auth/api';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchMyStaffAccess, recordScopeLabel, roleLabel } from '@/features/auth/staffAccess';
import { deletePushToken, fetchPushStatus } from '@/features/notifications/api';
import { isApiConfigured } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';

/** 내 계정: 아이디, 직무, 내 권한, 앱 알림 등록 상태, 비밀번호 바꾸기, 위기 알림 연락처, 로그아웃 */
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
        <ScrollView contentContainerStyle={styles.body}>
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

          <AccessCard />
          <PushCard />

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
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

/** 서버가 계산한 내 권한 (GET /api/me/staff-access) */
function AccessCard() {
  const access = useAsync(isApiConfigured ? 'staff-access' : null, fetchMyStaffAccess, () => '');
  if (access.state !== 'ready' || !access.data) return null;
  const a = access.data;
  const rows: [string, string][] = [
    ['학교 역할', roleLabel(a.school_role)],
    ['기록 열람', recordScopeLabel(a.student_record_scope)],
    ['관찰 기록 쓰기', a.can_write_observations ? '할 수 있어요' : '할 수 없어요'],
    ['위기 알림', a.receives_all_crisis_alerts ? '학교 전체 알림을 받아요' : '내 직무에 해당하는 알림만 받아요'],
    ['회의 소집', a.can_convene_meetings ? '할 수 있어요' : '참석만 해요'],
  ];
  return (
    <View style={styles.card}>
      <Text style={styles.cardTitle}>내 권한</Text>
      {rows.map(([k, v]) => (
        <View key={k} style={styles.kv}>
          <Text style={styles.kvKey}>{k}</Text>
          <Text style={styles.kvValue}>{v}</Text>
        </View>
      ))}
    </View>
  );
}

/** 이 계정에 앱 알림 토큰이 서버에 등록돼 있는지 (GET /api/me/push-subscription) */
function PushCard() {
  const status = useAsync(isApiConfigured ? 'push-status' : null, fetchPushStatus, () => '');
  if (status.state === 'idle' || status.state === 'loading') return null;
  let value: string;
  if (status.state === 'error') value = '확인하지 못했어요';
  else if (!status.data) value = '서버 알림 발송이 꺼져 있어요';
  else if (!status.data.registered) value = '등록되지 않았어요. 알림 권한을 켜고 앱을 다시 열어주세요';
  else {
    const platform = status.data.platform === 'IOS' ? 'iPhone' : status.data.platform === 'ANDROID' ? 'Android' : '';
    const at = status.data.updated_at ? new Date(status.data.updated_at) : null;
    const when = at ? `${at.getMonth() + 1}월 ${at.getDate()}일 등록` : '';
    value = ['받는 중', [platform, when].filter(Boolean).join(', ')].filter(Boolean).join(', ');
  }
  return (
    <View style={styles.card}>
      <Text style={styles.caption}>앱 알림</Text>
      <Text style={styles.value}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 15, fontWeight: '700', marginBottom: 6 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 16, paddingVertical: 5 },
  kvKey: { fontSize: 13.5, color: colors.ink3 },
  kvValue: { flexShrink: 1, fontSize: 13.5, fontWeight: '600', color: colors.ink, textAlign: 'right' },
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
