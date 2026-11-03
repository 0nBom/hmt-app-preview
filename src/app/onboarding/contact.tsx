import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Checkbox } from '@/components/Checkbox';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { TextField, type TextInputRef } from '@/components/TextField';
import { colors } from '@/constants/theme';
import { useOnboarding } from '@/features/onboarding/OnboardingContext';
import { useSubmitDutyRequest } from '@/features/onboarding/dutyRequests';
import { formatPhone, isValidPhone } from '@/features/onboarding/phone';

/** 직무 신청 2/3: 위기 알림 연락처 */
export default function ContactScreen() {
  const { phone, setPhone, extension, setExtension, privacyAgreed, setPrivacyAgreed } = useOnboarding();
  const [submitted, setSubmitted] = useState(false);
  const extRef = useRef<TextInputRef>(null);
  const { submit, submitting, error } = useSubmitDutyRequest();

  const phoneError = submitted && !isValidPhone(phone) ? '휴대폰 번호를 정확히 입력해주세요.' : undefined;
  const agreeError = submitted && !privacyAgreed;

  const next = () => {
    setSubmitted(true);
    if (!isValidPhone(phone) || !privacyAgreed) return;
    // 연락처 저장 API(PUT /api/me/crisis-contact)는 백엔드 미구현이라 직무 신청만 보낸다.
    submit();
  };

  return (
    <Screen
      progress={{ step: 2, label: '위기 알림 연락처' }}
      footer={
        <>
          {error && <Text style={styles.footerError}>{error}</Text>}
          <Button label={submitting ? '신청하는 중…' : '다음'} disabled={submitting} onPress={next} />
        </>
      }
    >
      <Title>위기 알림을 놓치지 않게{'\n'}연락처를 받아둘게요</Title>
      <Description>
        앱 알림을 10분 안에 확인하지 않으면 이 번호로 문자를 보내요.{'\n'}위기 알림 직무에만 받는 정보예요.
      </Description>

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
        label="학교 내선"
        help={'기록자 화면의 "담당자 전화" 버튼에 쓰여요'}
        placeholder="[내선 번호]"
        keyboardType="number-pad"
        maxLength={6}
        value={extension}
        onChangeText={(v) => setExtension(v.replace(/\D/g, ''))}
      />

      <View style={styles.agree}>
        <Checkbox
          checked={privacyAgreed}
          onChange={setPrivacyAgreed}
          label="[필수] 개인정보 수집·이용 동의"
          description="목적: 위기 알림 재전송 · 보관: 직무 해제 시 즉시 삭제"
        />
        {agreeError && (
          <Text style={styles.error}>개인정보 수집·이용에 동의해야 위기 알림을 받을 수 있어요.</Text>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  agree: { marginTop: 20 },
  error: { fontSize: 11.5, color: colors.danger, marginTop: 6 },
  footerError: { fontSize: 12, color: colors.danger, textAlign: 'center' },
});
