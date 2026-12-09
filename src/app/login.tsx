import { useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';

import { Button, LinkButton } from '@/components/Button';
import { Screen } from '@/components/Screen';
import { Description, Text, Title } from '@/components/Text';
import { TextField, type TextInputRef } from '@/components/TextField';
import { colors, radius } from '@/constants/theme';
import { onConnectCode, takePendingConnectCode } from '@/features/auth/appLink';
import { DevSessionForm } from '@/features/auth/DevSessionForm';
import { QrScanner } from '@/features/auth/QrScanner';
import { isPasskeySupported } from '@/features/auth/passkey';
import { checkNewPassword, PASSWORD_MAX, PASSWORD_MIN } from '@/features/auth/password';
import { useSignIn } from '@/features/auth/useSignIn';
import { isApiConfigured, isDevSession } from '@/lib/api/client';

const LOGIN_ID = /^[a-zA-Z0-9._-]{3,64}$/;
/** 관리자가 발급한 일회용 활성화 코드 (서버 IssuedActivationInput: 43자) */
const ACTIVATION_CODE = /^\S{43}$/;

/** 로그인 화면으로 돌아온 이유 (?notice=) */
const NOTICES: Record<string, string> = {
  'password-changed': '비밀번호를 바꿨어요. 새 비밀번호로 다시 로그인해주세요.',
  // 서버는 동시 로그인을 1개만 둔다. 다른 기기에서 로그인했거나 세션이 만료되면 여기로 온다
  'session-ended': '다른 기기에서 로그인했거나 로그인 시간이 지나 로그아웃됐어요. 다시 로그인해주세요.',
};

/**
 * 학교 계정 로그인.
 * 휴대폰 앱: 웹에서 "앱 연결"로 띄운 QR을 읽으면 바로 들어간다(scan). 아이디·비밀번호 로그인은 보조 수단이다.
 * 웹 미리보기: 아이디·비밀번호 → 패스키. 처음에는 받은 아이디·일회용 코드로 비밀번호를 정한다(issued).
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
  // 비밀번호를 바꾸거나 다른 기기에서 로그인해 세션이 끝나면 여기로 돌아온다
  const { notice: noticeParam } = useLocalSearchParams<{ notice?: string }>();
  const notice =
    flow.notice ?? (flow.step === flow.startStep ? NOTICES[noticeParam ?? ''] ?? null : null);
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  // 입력 오류는 제출을 눌러 본 단계에서만 보여준다
  const [triedStep, setTriedStep] = useState<string | null>(null);
  const tried = triedStep === flow.step;
  const setTried = (on: boolean) => setTriedStep(on ? flow.step : null);
  const passwordRef = useRef<TextInputRef>(null);
  const codeRef = useRef<TextInputRef>(null);
  const newPasswordRef = useRef<TextInputRef>(null);
  const confirmRef = useRef<TextInputRef>(null);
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
  // 시연 모드에서는 패스키를 쓰지 않는다
  const passkeyNote = isApiConfigured && !isPasskeySupported && (
    <View style={styles.note}>
      <Text style={styles.noteText}>
        이 기기에서는 패스키를 쓸 수 없어요. iOS 16·Android 9 이상에서 화면 잠금을 켜고, Expo Go 가 아닌 개발
        빌드로 실행해주세요.
      </Text>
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
      // 개발 전용: 웹 시안과 같은 로컬 서버의 가짜 세션 (EXPO_PUBLIC_DEV_SESSION=1)
      if (isDevSession) {
        return <DevSessionForm busy={flow.busy} error={flow.error} notice={notice} onStart={flow.signInDev} />;
      }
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
              <LinkButton
                label="관리자에게 받은 코드로 처음 시작하기"
                onPress={() => {
                  setTried(false);
                  setPassword('');
                  flow.goTo('issued');
                }}
              />
              {isApiConfigured && Platform.OS !== 'web' && (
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
            {!isApiConfigured
              ? '시연 모드예요. 아이디와 비밀번호를 아무거나 넣으면 들어가요.'
              : Platform.OS !== 'web'
                ? '이 휴대폰을 처음 쓸 때는 웹에 뜬 QR로 연결해요. 그다음부터는 아이디와 비밀번호로 들어와요.'
                : '아이디와 비밀번호를 확인한 뒤 패스키로 한 번 더 확인해요.'}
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

    case 'passkey':
    case 'transfer': {
      const transfer = flow.step === 'transfer';
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={
                  flow.busy ? '확인하는 중…' : transfer ? '여기서 계속하기' : '패스키로 확인'
                }
                disabled={flow.busy}
                onPress={() => flow.verifyPasskey(transfer)}
              />
              <LinkButton label="다른 계정으로 로그인" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>{transfer ? '다른 곳에 로그인되어 있어요' : '패스키로 한 번 더 확인해요'}</Title>
          <Description>
            {transfer
              ? '한 번에 한 곳에서만 로그인할 수 있어요. 여기서 계속하면 패스키로 확인한 뒤 다른 곳은 로그아웃돼요.'
              : '등록해 둔 지문·얼굴·PIN으로 확인합니다.'}
          </Description>
          {noticeBox}
          {passkeyNote}
        </Screen>
      );
    }

    case 'register':
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={flow.busy ? '등록하는 중…' : '이 기기에 패스키 등록'}
                disabled={flow.busy}
                onPress={flow.registerPasskey}
              />
              <LinkButton label="다른 계정으로 로그인" onPress={() => flow.goTo('credentials')} />
            </>
          }
        >
          <Title>아직 등록된 패스키가 없어요</Title>
          <Description>
            이 기기에 패스키를 만들어 두면 다음부터 비밀번호와 패스키로 로그인해요.{'\n'}등록이 끝나면 다시
            로그인해야 해요.
          </Description>
          {noticeBox}
          {passkeyNote}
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

    case 'issued': {
      const errors = tried ? checkNewPassword('', newPassword, confirm) : {};
      const codeBad = tried && !ACTIVATION_CODE.test(code.trim());
      const submit = () => {
        setTried(true);
        const e = checkNewPassword('', newPassword, confirm);
        if (!LOGIN_ID.test(loginId.trim()) || !ACTIVATION_CODE.test(code.trim()) || e.next || e.confirm) return;
        flow.activateIssued({ login_id: loginId, activation_code: code, password: newPassword });
      };
      const back = () => {
        setTried(false);
        setCode('');
        setNewPassword('');
        setConfirm('');
        flow.goTo('credentials');
      };
      return (
        <Screen
          footer={
            <>
              {footerError}
              <Button
                label={flow.busy ? '진행하는 중…' : '비밀번호 정하고 패스키 만들기'}
                disabled={flow.busy}
                onPress={submit}
              />
              <LinkButton label="이미 시작했어요. 로그인할게요" onPress={back} />
            </>
          }
        >
          <Title>처음 시작하기</Title>
          <Description>
            관리자에게 받은 아이디와 일회용 코드를 넣고, 앞으로 쓸 비밀번호를 정해주세요.{'\n'}코드는 받은 뒤
            30분 동안만 쓸 수 있어요.
          </Description>
          <TextField
            label="아이디"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="username"
            textContentType="username"
            value={loginId}
            onChangeText={setLoginId}
            returnKeyType="next"
            onSubmitEditing={() => codeRef.current?.focus()}
            error={idError}
          />
          <TextField
            ref={codeRef}
            label="일회용 코드"
            help="받은 코드 43자를 그대로 붙여 넣어주세요."
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            value={code}
            onChangeText={setCode}
            returnKeyType="next"
            onSubmitEditing={() => newPasswordRef.current?.focus()}
            error={codeBad ? '코드 43자를 빠짐없이 넣어주세요.' : undefined}
          />
          <TextField
            ref={newPasswordRef}
            label="새 비밀번호"
            help={`${PASSWORD_MIN}자 이상. 관리자는 이 비밀번호를 알 수 없어요.`}
            secureTextEntry
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            value={newPassword}
            onChangeText={setNewPassword}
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
          {passkeyNote}
        </Screen>
      );
    }
  }
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  footerError: { fontSize: 12, color: colors.danger, textAlign: 'center' },
  note: { backgroundColor: colors.blueSoft, borderRadius: radius.lg, padding: 14, marginTop: 20 },
  noteText: { fontSize: 12, lineHeight: 18, color: colors.blueBody },
  ok: { backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 12, marginTop: 16 },
  okText: { fontSize: 12.5, lineHeight: 18, color: colors.primaryInk },
});
