import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { BackHeader } from '@/components/BackHeader';
import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { Text } from '@/components/Text';
import { TextField, type TextInputRef } from '@/components/TextField';
import { colors, MAX_APP_WIDTH, radius, space } from '@/constants/theme';
import {
  CRISIS_CONTACT_CONSENT_VERSION,
  crisisContactErrorMessage,
  deleteCrisisContact,
  fetchCrisisContact,
  saveCrisisContact,
} from '@/features/crisis/api';
import { useAuth } from '@/features/auth/AuthContext';
import { formatPhone, isValidPhone } from '@/features/onboarding/phone';
import { useAsync } from '@/lib/useAsync';

/**
 * 내 계정 > 위기 알림 연락처 (GET/PUT/DELETE /api/me/crisis-contact).
 * 위기 알림을 10분 안에 확인하지 않으면 이 번호로 문자가 간다. 위기 알림 직무가 승인된 담당자만 저장할 수 있다.
 * 서버는 등록 여부만 알려주고 번호는 돌려주지 않아서, 바꿀 때는 새로 입력한다.
 */
export default function CrisisContactScreen() {
  const status = useAsync('crisis-contact', fetchCrisisContact, (e) =>
    crisisContactErrorMessage(e, '연락처 상태를 불러오지 못했어요.'),
  );
  const [phone, setPhone] = useState('');
  const [extension, setExtension] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const extRef = useRef<TextInputRef>(null);
  // 승인된 직무가 하나도 없으면 서버가 저장을 거절한다. 미리 알려 준다(실제 판단은 서버)
  const { me } = useAuth();
  const noDuty = me != null && me.duty_codes.length === 0;

  const registered = status.state === 'ready' && status.data.registered;
  const phoneError = tried && !isValidPhone(phone) ? '휴대폰 번호를 정확히 입력해주세요.' : undefined;

  const run = async (task: () => Promise<string>, fallback: string) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await task());
      status.reload();
    } catch (e) {
      setError(crisisContactErrorMessage(e, fallback));
    } finally {
      setBusy(false);
      setConfirmDelete(false);
    }
  };

  const save = () => {
    setTried(true);
    if (!isValidPhone(phone) || !agreed) return;
    run(async () => {
      await saveCrisisContact(phone.replace(/\D/g, ''), extension || null);
      setPhone('');
      setExtension('');
      setAgreed(false);
      setTried(false);
      return '연락처를 저장했어요.';
    }, '연락처를 저장하지 못했어요.');
  };

  const remove = () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    run(async () => {
      await deleteCrisisContact();
      return '연락처를 삭제했어요. 위기 알림 문자를 받지 않아요.';
    }, '연락처를 삭제하지 못했어요.');
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.frame} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <BackHeader title="위기 알림 연락처" />
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.desc}>
            위기 알림을 10분 안에 확인하지 않으면 이 번호로 문자를 보내요. 위기 알림 직무가 승인된 담당자만 등록할 수
            있어요.
          </Text>
          {noDuty && (
            <Text style={styles.desc}>아직 승인된 직무가 없어요. 학교 관리자가 직무를 승인하면 등록할 수 있어요.</Text>
          )}

          <View style={styles.card}>
            {status.state === 'loading' ? (
              <ActivityIndicator color={colors.primary} />
            ) : status.state === 'error' ? (
              <Text style={styles.statusError}>{status.message}</Text>
            ) : status.state === 'ready' ? (
              <>
                <Text style={styles.caption}>지금 상태</Text>
                <Text style={[styles.value, !registered && styles.valueMuted]}>
                  {registered ? '등록됨' : '등록 안 됨'}
                </Text>
                {registered && status.data.consented_at && (
                  <Text style={styles.meta}>
                    {new Date(status.data.consented_at).toLocaleDateString('ko-KR')} 동의 · 동의서{' '}
                    {status.data.consent_version}
                  </Text>
                )}
              </>
            ) : null}
          </View>

          {notice && (
            <View style={styles.ok} accessibilityLiveRegion="polite">
              <Text style={styles.okText}>{notice}</Text>
            </View>
          )}

          <Text style={styles.section}>{registered ? '번호 바꾸기' : '번호 등록'}</Text>
          <TextField
            label="휴대폰 번호"
            placeholder="010-0000-0000"
            keyboardType="number-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            maxLength={13}
            value={phone}
            onChangeText={(v) => setPhone(formatPhone(v))}
            returnKeyType="next"
            onSubmitEditing={() => extRef.current?.focus()}
            error={phoneError}
          />
          <TextField
            ref={extRef}
            label="학교 내선 (선택)"
            keyboardType="number-pad"
            maxLength={6}
            value={extension}
            onChangeText={(v) => setExtension(v.replace(/\D/g, ''))}
          />
          <View style={styles.agree}>
            <Checkbox
              checked={agreed}
              onChange={setAgreed}
              label="[필수] 개인정보 수집·이용 동의"
              description={`목적: 위기 알림 재전송 · 보관: 직무 해제 시 즉시 삭제 · 동의서 ${CRISIS_CONTACT_CONSENT_VERSION}`}
            />
            {tried && !agreed && (
              <Text style={styles.fieldError}>개인정보 수집·이용에 동의해야 등록할 수 있어요.</Text>
            )}
          </View>

          {registered && (
            <Pressable
              accessibilityRole="button"
              onPress={remove}
              disabled={busy}
              style={({ pressed }) => [styles.delete, pressed && styles.pressed]}
            >
              <Text style={styles.deleteText}>
                {confirmDelete ? '한 번 더 누르면 연락처가 삭제돼요' : '연락처 삭제'}
              </Text>
            </Pressable>
          )}
        </ScrollView>
        <View style={styles.footer}>
          {error && (
            <Text style={styles.error} accessibilityRole="alert">
              {error}
            </Text>
          )}
          <Button
            label={busy ? '저장하는 중…' : registered ? '새 번호로 저장' : '연락처 저장'}
            disabled={busy}
            onPress={save}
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
  desc: { fontSize: 13, lineHeight: 20, color: colors.ink2 },
  card: {
    marginTop: 14,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  caption: { fontSize: 12, color: colors.ink3 },
  value: { fontSize: 15, fontWeight: '600', marginTop: 2, color: colors.primary },
  valueMuted: { color: colors.ink2 },
  meta: { fontSize: 12, color: colors.ink3, marginTop: 4 },
  statusError: { fontSize: 13, lineHeight: 19, color: colors.danger },
  ok: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, marginTop: 12 },
  okText: { fontSize: 12.5, lineHeight: 18, color: colors.primaryInk },
  section: { fontSize: 14, fontWeight: '700', marginTop: 24 },
  agree: { marginTop: 16 },
  fieldError: { fontSize: 12, color: colors.danger, marginTop: 6 },
  delete: { alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 16, marginTop: 16 },
  deleteText: { fontSize: 13, fontWeight: '600', color: colors.danger },
  pressed: { opacity: 0.6 },
  footer: { paddingHorizontal: space.gutter, paddingTop: 12, paddingBottom: 16, gap: 12 },
  error: { fontSize: 12, color: colors.danger, textAlign: 'center' },
});
