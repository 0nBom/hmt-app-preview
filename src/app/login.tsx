import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { Button, LinkButton } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { TextField, type TextInputRef } from '@/components/TextField';
import { colors, radius } from '@/constants/theme';
import { PASSWORD_MIN_LENGTH } from '@/features/auth/api';
import { onConnectCode, takePendingConnectCode } from '@/features/auth/appLink';
import { QrScanner } from '@/features/auth/QrScanner';
import { useSignIn } from '@/features/auth/useSignIn';

const LOGIN_ID = /^[a-zA-Z0-9._-]{3,64}$/;

/** 로그인 화면으로 돌아온 이유 (?notice=) */
const NOTICES: Record<string, string> = {
  // 서버는 동시 로그인을 1개만 둔다. 다른 기기에서 로그인했거나 세션이 만료되면 여기로 온다
  'session-ended': '다른 기기에서 로그인했거나 로그인 시간이 지나 로그아웃됐어요. 다시 로그인해주세요.',
};

/**
 * 학교 계정 로그인.
 * 휴대폰 앱: 처음에는 웹에서 "앱 연결"로 띄운 QR을 읽어 이 휴대폰을 연결한다(scan).
 * 그다음부터는 지문·얼굴만 확인하고 들어온다(biometric). 아이디·비밀번호 로그인은 보조 수단이다.
 * 교육청 관리자는 아이디·비밀번호 다음에 패스키로 확인한다(passkey). 계정 처음 켜기는 웹에서 한다.
 * 임시 비밀번호로 로그인하면 여기서 새 비밀번호를 정하고 다시 로그인한다(change-password).
 */
export default function LoginScreen() {
  // 시스템 카메라로 연 앱 연결 링크(/app/connect)에서 넘어왔으면 그 코드로 바로 연결한다
  const [initialCode] = useState(takePendingConnectCode);
  const flow = useSignIn(initialCode);
  // 로그인 화면이 떠 있는 동안 시스템 카메라로 새 QR을 찍어도 그 코드로 연결한다
  const connectRef = useRef(flow.connectWithQr);
  useEffect(() => {
    connectRef.current = flow.connectWithQr;
  });
  useEffect(() => onConnectCode((code) => void connectRef.current(code)), []);
  // 다른 기기에서 로그인해 세션이 끝나면 여기로 돌아온다
  const { notice: noticeParam } = useLocalSearchParams<{ notice?: string }>();
  const notice =
    flow.notice ?? (flow.step === flow.startStep ? NOTICES[noticeParam ?? ''] ?? null : null);
  // 손대기 전에는 마지막으로 로그인한 아이디를 미리 보여준다
  const [typedLoginId, setLoginId] = useState<string | null>(null);
  const loginId = typedLoginId ?? flow.lastLoginId ?? '';
  // 지문·얼굴 로그인 화면에 들어오면 인식 창을 한 번 바로 띄운다
  const autoPrompted = useRef(false);
  const signInWithBiometric = flow.signInWithBiometric;
  const unlock = flow.unlock;
  useEffect(() => {
    if ((flow.step !== 'biometric' && flow.step !== 'unlock') || autoPrompted.current) return;
    autoPrompted.current = true;
    void (flow.step === 'unlock' ? unlock() : signInWithBiometric());
  }, [flow.step, signInWithBiometric, unlock]);
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newPassword2, setNewPassword2] = useState('');
  const newPassword2Ref = useRef<TextInputRef>(null);
  // 입력 오류는 제출을 눌러 본 단계에서만 보여준다
  const [triedStep, setTriedStep] = useState<string | null>(null);
  const tried = triedStep === flow.step;
  const setTried = (on: boolean) => setTriedStep(on ? flow.step : null);
  const passwordRef = useRef<TextInputRef>(null);
  // QR을 다시 읽을 때 스캐너를 새로 띄운다
  const [scanKey, setScanKey] = useState(0);
  const [scanHint, setScanHint] = useState<string | null>(null);

  const idError = tried && !LOGIN_ID.test(loginId.trim()) ? '아이디는 영문·숫자·._- 3~64자예요.' : undefined;

  const footerError = flow.error && (
    <Text style={styles.footerError} accessibilityRole="alert">
      {flow.error}
    </Text>
  );
  const noticeBox = notice && (
    <View style={styles.ok}>
      <Text style={styles.okText}>{notice}</Text>
    </View>
  );
  switch (flow.step) {
    case 'checking':
      // 세션 확인이 일시 오류(429, 서버, 네트워크)로 실패하면 로그아웃시키지 않고 다시 시도하게 한다
      if (flow.error) {
        return (
          <Screen
            footer={
              <>
                {footerError}
                <Button label="다시 시도" onPress={flow.recheck} />
                <LinkButton label="로그인 화면으로" onPress={() => flow.goTo(flow.startStep)} />
              </>
            }
          >
            <Title>로그인 상태를 확인하지 못했어요</Title>
          </Screen>
        );
      }
      return (
        <Screen>
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        </Screen>
      );

    case 'credentials': {
      const submit = () => {
        setTried(true);
        if (!LOGIN_ID.test(loginId.trim()) || !password) return;
        flow.signIn(loginId, password);
      };
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button label={flow.busy ? '확인하는 중…' : '로그인'} disabled={flow.busy} onPress={submit} />
              {Platform.OS !== 'web' && (
                <LinkButton
                  label="웹에 뜬 QR로 연결하기"
                  onPress={() => {
                    setScanHint(null);
                    setScanKey((k) => k + 1);
                    flow.goTo('scan');
                  }}
                />
              )}
            </>
          }
        >
          <Title>학교 계정으로 로그인</Title>
          <Description>
            {Platform.OS !== 'web'
              ? '이 휴대폰을 처음 쓸 때는 웹에 뜬 QR로 연결해요. 그다음부터는 지문이나 얼굴, 또는 아이디와 비밀번호로 들어와요.'
              : '웹 미리보기예요. 아이디와 비밀번호로 로그인해요.'}
          </Description>
          {noticeBox}
          <TextField
            label="아이디"
            placeholder="teacher.example"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            value={loginId}
            onChangeText={setLoginId}
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            error={idError}
          />
          <TextField
            ref={passwordRef}
            label="비밀번호"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="current-password"
            textContentType="password"
            value={password}
            onChangeText={setPassword}
            returnKeyType="go"
            onSubmitEditing={submit}
            error={tried && !password ? '비밀번호를 입력해주세요.' : undefined}
          />
        </Screen>
      );
    }

    case 'biometric':
    case 'unlock':
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={flow.busy ? '확인하는 중…' : '지문·얼굴로 로그인'}
                disabled={flow.busy}
                onPress={flow.step === 'unlock' ? flow.unlock : flow.signInWithBiometric}
              />
              <LinkButton label="아이디와 비밀번호로 로그인" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>지문이나 얼굴로 로그인</Title>
          <Description>
            {flow.lastLoginId ? `${flow.lastLoginId} 계정이에요. ` : ''}
            이 휴대폰에 등록한 지문이나 얼굴을 확인하면 비밀번호 없이 바로 들어가요.
          </Description>
          {noticeBox}
          {flow.busy && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
        </Screen>
      );

    case 'offer-biometric':
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button label={flow.busy ? '켜는 중…' : '다시 켜기'} disabled={flow.busy} onPress={flow.enableBiometric} />
              <LinkButton label="나중에" onPress={flow.skipBiometric} />
            </>
          }
        >
          <Title>{flow.error ? '지문·얼굴 로그인을 켜지 못했어요' : '지문·얼굴 로그인을 켜고 있어요'}</Title>
          <Description>
            다음부터 이 휴대폰에서는 비밀번호 없이 지문이나 얼굴만 확인하고 들어와요. 켤 때 한 번 확인해요. 로그인한 뒤
            2분 안에만 켤 수 있어요.
          </Description>
          {flow.busy && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
        </Screen>
      );

    case 'web-required':
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button label="다른 계정으로 로그인" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>휴대폰 앱에서 연결해주세요</Title>
          <Description>
            이 계정은 아직 연결된 기기가 없어요. 학맞통 웹에서 앱 연결 QR을 띄우고 휴대폰 앱으로 읽어 연결해주세요.
            웹 미리보기에서는 패스키를 쓸 수 없어서 여기서는 더 진행할 수 없어요.
          </Description>
          {noticeBox}
        </Screen>
      );

    case 'change-password': {
      const tooShort = newPassword.length < PASSWORD_MIN_LENGTH;
      const mismatch = newPassword !== newPassword2;
      const submit = () => {
        setTried(true);
        if (tooShort || mismatch) return;
        flow.changePassword(newPassword);
      };
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={flow.busy ? '바꾸는 중…' : '새 비밀번호로 바꾸기'}
                disabled={flow.busy}
                onPress={submit}
              />
              <LinkButton
                label="처음으로"
                onPress={() => {
                  setNewPassword('');
                  setNewPassword2('');
                  setPassword('');
                  flow.goTo('credentials');
                }}
              />
            </>
          }
        >
          <Title>새 비밀번호를 정해주세요</Title>
          <Description>
            관리자가 발급한 임시 비밀번호로 로그인했어요. 앞으로 쓸 비밀번호를 정하면 그 비밀번호로 바로 다시 로그인해요.
          </Description>
          {noticeBox}
          <TextField
            label="새 비밀번호"
            help={`${PASSWORD_MIN_LENGTH}자 이상. 아이디나 임시 비밀번호와 다르게 정해주세요.`}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            value={newPassword}
            onChangeText={setNewPassword}
            returnKeyType="next"
            onSubmitEditing={() => newPassword2Ref.current?.focus()}
            error={tried && tooShort ? `${PASSWORD_MIN_LENGTH}자 이상으로 정해주세요.` : undefined}
          />
          <TextField
            ref={newPassword2Ref}
            label="새 비밀번호 확인"
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            value={newPassword2}
            onChangeText={setNewPassword2}
            returnKeyType="go"
            onSubmitEditing={submit}
            error={tried && !tooShort && mismatch ? '두 비밀번호가 달라요.' : undefined}
          />
        </Screen>
      );
    }

    case 'passkey':
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={flow.busy ? '확인하는 중…' : '패스키로 확인'}
                disabled={flow.busy}
                onPress={() => flow.confirmPasskey()}
              />
              <LinkButton
                label="학교 선생님: 웹에 뜬 QR로 연결하기"
                onPress={() => {
                  setScanHint(null);
                  setScanKey((k) => k + 1);
                  flow.linkWithQr();
                }}
              />
            </>
          }
        >
          <Title>패스키로 확인해주세요</Title>
          <Description>
            교육청 관리자 계정은 웹에서 만든 패스키로 확인하면 관할 학교 통계로 들어가요. 학교 선생님은 패스키 대신 웹에
            뜬 QR로 이 휴대폰을 연결해주세요.
          </Description>
          {noticeBox}
          {flow.busy && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
        </Screen>
      );

    case 'passkey-transfer':
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={flow.busy ? '확인하는 중…' : '이 휴대폰으로 로그인'}
                disabled={flow.busy}
                onPress={() => flow.confirmPasskey(true)}
              />
              <LinkButton label="취소" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>다른 기기에 로그인돼 있어요</Title>
          <Description>
            이 계정은 한 기기에서만 로그인할 수 있어요. 이 휴대폰으로 로그인하면 다른 기기의 로그인은 끝나요. 패스키를 한
            번 더 확인해요.
          </Description>
        </Screen>
      );

    case 'app-device':
    case 'device-verify': {
      const first = flow.step === 'app-device';
      return (
        <Screen
          footer={
            <>
              {footerError}
              {!flow.busy && flow.error && <Button label="다시 시도" onPress={flow.retryDevice} />}
              <LinkButton label="다른 계정으로 로그인" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>{first ? '이 기기를 등록하고 있어요' : '등록된 기기인지 확인하고 있어요'}</Title>
          <Description>
            {first
              ? '학생 정보는 등록된 기기에서만 열려요. 이 기기에 보안 키를 만들어 계정에 연결해요. 한 계정에 기기 하나만 등록할 수 있어요.'
              : '이 기기에 보관한 보안 키로 확인하면 바로 들어가요.'}
          </Description>
          {flow.busy && (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          )}
        </Screen>
      );
    }

    case 'scan': {
      const rescan = () => {
        setScanHint(null);
        setScanKey((k) => k + 1);
        flow.goTo('scan');
      };
      return (
        <Screen
          footer={
            <>
              {footerError}
              {!flow.busy && flow.error && <Button label="QR 다시 읽기" onPress={rescan} />}
              <LinkButton label="아이디로 로그인" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>웹에 뜬 QR을 비춰주세요</Title>
          <Description>
            컴퓨터에서 학맞통 웹에 로그인하고 앱 연결을 누르면 QR이 나와요. QR을 읽으면 바로 들어가요. 처음 연결하면
            이 휴대폰이 계정에 등록돼요.
          </Description>
          {noticeBox}
          {flow.busy ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            !flow.error && (
              <QrScanner
                key={scanKey}
                onCode={flow.connectWithQr}
                onInvalid={() => setScanHint('학맞통 앱 연결 QR이 아니에요. 웹에 뜬 QR을 비춰주세요.')}
              />
            )
          )}
          {scanHint && !flow.error && <Text style={styles.footerError}>{scanHint}</Text>}
        </Screen>
      );
    }

  }
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  footerError: { fontSize: 12, color: colors.danger, textAlign: 'center' },
  ok: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, marginTop: 16 },
  okText: { fontSize: 12.5, lineHeight: 18, color: colors.primaryInk },
});
