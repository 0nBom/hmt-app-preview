import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';

import { Badge } from '@/components/Badge';
import { Button, LinkButton } from '@/components/Button';
import { FingerprintIcon, HomeIcon } from '@/components/Icons';
import { Screen } from '@/components/Screen';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';
import { markUnlocked, takePendingHref } from '@/features/notifications/routes';
import { STAFF_NAME, useOnboarding } from '@/features/onboarding/OnboardingContext';

type BioState = 'idle' | 'reading' | 'ok';

const HINT: Record<BioState, string> = {
  idle: '지문이나 얼굴로 열기',
  reading: '확인하는 중…',
  ok: '확인됐어요',
};

/** 앱 잠금 해제 (지문/얼굴/PIN) */
export default function UnlockScreen() {
  const { duties } = useOnboarding();
  const [bio, setBio] = useState<BioState>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const [pulse] = useState(() => new Animated.Value(0));
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (bio !== 'reading') {
      pulse.stopAnimation();
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, { toValue: 1, duration: 900, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [bio, pulse]);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  // 시연용: 실제 구현 시 expo-local-authentication 의 authenticateAsync 로 교체
  const unlock = () => {
    if (bio !== 'idle') return;
    setNotice(null);
    setBio('reading');
    later(() => setBio('ok'), 1100);
    later(() => {
      markUnlocked();
      router.replace('/home');
      // 잠금 중에 누른 알림이 있으면 홈 위에 연다
      const next = takePendingHref();
      if (next) router.push(next);
    }, 1500);
  };

  const ringScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.45] });
  const ringOpacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.35, 0] });

  return (
    <Screen
      background={colors.surface}
      footer={
        <>
          <View style={styles.net}>
            <HomeIcon />
            <Text style={styles.netText}>학교망 접속 · 직무에 맞는 모든 기능이 열려요.</Text>
          </View>
          <Button label="열기 (시연용)" onPress={unlock} />
        </>
      }
    >
      <View style={styles.center}>
        <Text style={styles.name} accessibilityRole="header">
          {STAFF_NAME} 선생님
        </Text>
        {duties.length > 0 && (
          <View style={styles.badges}>
            {duties.map((d) => (
              <Badge key={d.code} label={d.name} tone="role" />
            ))}
          </View>
        )}

        <View style={styles.bioWrap}>
          <Animated.View
            pointerEvents="none"
            style={[styles.ring, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="지문이나 얼굴로 열기"
            onPress={unlock}
            style={({ pressed }) => [styles.bio, (pressed || bio === 'ok') && styles.bioActive]}
          >
            <FingerprintIcon color={bio === 'ok' ? '#fff' : colors.primary} />
          </Pressable>
        </View>

        <Text style={styles.hint}>{HINT[bio]}</Text>
        <LinkButton label="PIN으로 열기" onPress={() => setNotice('PIN 입력 화면은 시안 범위 밖이에요')} />
        {notice && <Text style={styles.notice}>{notice}</Text>}
      </View>
    </Screen>
  );
}

const BIO = 84;

const styles = StyleSheet.create({
  center: { alignItems: 'center', paddingTop: 48 },
  name: { fontSize: 20, fontWeight: '700', letterSpacing: -0.5, marginBottom: 8 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  bioWrap: { marginTop: 30, width: BIO, height: BIO, alignItems: 'center', justifyContent: 'center' },
  ring: {
    position: 'absolute',
    width: BIO,
    height: BIO,
    borderRadius: BIO / 2,
    backgroundColor: colors.primary,
  },
  bio: {
    width: BIO,
    height: BIO,
    borderRadius: BIO / 2,
    borderWidth: 2,
    borderColor: colors.primary,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bioActive: { backgroundColor: colors.primary },
  hint: { fontSize: 12.5, color: colors.ink2, marginTop: 18, marginBottom: 4 },
  notice: { fontSize: 11.5, color: colors.ink3, marginTop: 10 },
  net: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.primarySoft,
    borderRadius: radius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  netText: { fontSize: 11.5, color: colors.primaryInk },
});
