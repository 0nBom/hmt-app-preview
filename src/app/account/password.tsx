import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { TextField, type TextInputRef } from '@/components/TextField';
import { colors, MAX_APP_WIDTH, radius, space } from '@/constants/theme';
import { useAuth } from '@/features/auth/AuthContext';
import { changePassword, changePasswordErrorMessage } from '@/features/auth/changePassword';
import { isPasskeySupported } from '@/features/auth/passkey';
import { checkNewPassword, PASSWORD_MAX, PASSWORD_MIN } from '@/features/auth/password';
import { isApiConfigured, isAuthError } from '@/lib/api/client';

/**
 * 내 계정 > 비밀번호 바꾸기.
 * 서버(POST /api/security/actions/* PASSWORD_CHANGE)는 패스키로 한 번 더 확인한 뒤 바꾸고, 모든 기기에서 로그아웃시킨다.
 */
export default function ChangePasswordScreen() {
  const { setLoginId } = useAuth();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nextRef = useRef<TextInputRef>(null);
  const confirmRef = useRef<TextInputRef>(null);

  const errors = tried ? checkNewPassword(current, next, confirm) : {};
  const currentError = tried && !current ? '지금 비밀번호를 입력해주세요.' : undefined;

  const submit = async () => {
    setTried(true);
    const e = checkNewPassword(current, next, confirm);
    if (!current || e.next || e.confirm || busy) return;
    setBusy(true);
    setError(null);
    try {
      await changePassword(current, next);
      setLoginId(null);
      router.replace({ pathname: '/login', params: { notice: 'password-changed' } });
    } catch (err) {
      // 세션이 끝난 오류면 AuthProvider 가 로그인 화면으로 보낸다
      if (!isAuthError(err)) setError(changePasswordErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.frame} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <BackHeader title="비밀번호 바꾸기" />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <View style={styles.note}>
            <Text style={styles.noteText}>
              바꾸기 전에 패스키로 한 번 더 확인해요. 바꾸면 모든 기기에서 로그아웃되니 새 비밀번호로 다시
              로그인해주세요.
            </Text>
          </View>
          <TextField
            label="지금 비밀번호"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            value={current}
            onChangeText={setCurrent}
            returnKeyType="next"
            onSubmitEditing={() => nextRef.current?.focus()}
            error={currentError}
          />
          <TextField
            ref={nextRef}
            label="새 비밀번호"
            help={`${PASSWORD_MIN}자 이상. 긴 문장처럼 정하면 기억하기 쉬워요.`}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            value={next}
            onChangeText={setNext}
            maxLength={PASSWORD_MAX}
            returnKeyType="next"
            onSubmitEditing={() => confirmRef.current?.focus()}
            error={errors.next}
          />
          <TextField
            ref={confirmRef}
            label="새 비밀번호 확인"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            value={confirm}
            onChangeText={setConfirm}
            maxLength={PASSWORD_MAX}
            returnKeyType="go"
            onSubmitEditing={submit}
            error={errors.confirm}
          />
          {isApiConfigured && !isPasskeySupported && (
            <Text style={styles.warn}>
              이 기기에서는 패스키를 쓸 수 없어 비밀번호를 바꿀 수 없어요. 화면 잠금을 켜고 개발 빌드에서 진행해주세요.
            </Text>
          )}
        </ScrollView>
        <View style={styles.footer}>
          {error && (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          )}
          <Button
            label={busy ? '확인하는 중…' : '패스키로 확인하고 바꾸기'}
            disabled={busy}
            onPress={submit}
          />
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, alignItems: 'center', backgroundColor: colors.bg },
  frame: { flex: 1, width: '100%', maxWidth: MAX_APP_WIDTH },
  body: { paddingHorizontal: space.gutter, paddingTop: 16, paddingBottom: 24 },
  note: { backgroundColor: colors.blueSoft, borderRadius: radius.lg, padding: 14 },
  noteText: { fontSize: 12.5, lineHeight: 19, color: colors.blueBody },
  warn: { fontSize: 12, lineHeight: 18, color: colors.ink2, marginTop: 16 },
  footer: { paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: 16, gap: 12 },
  error: { fontSize: 12, color: colors.danger, textAlign: 'center' },
});
