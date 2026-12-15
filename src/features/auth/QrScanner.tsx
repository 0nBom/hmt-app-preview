import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

import { parseAppConnectLink } from './appLink';

/**
 * 웹 "앱 연결" QR을 한 번 읽으면 onCode 를 부른다. 같은 QR을 여러 번 읽어도 한 번만 넘긴다.
 *
 * 카메라 권한은 앱이 따로 안내창을 띄우지 않고 OS 권한 창으로 바로 묻는다(App Store 지침 5.1.1(iv)).
 * 다시 물을 수 없을 때만 설정으로 가는 버튼을 보여준다.
 */
export function QrScanner({ onCode, onInvalid }: { onCode: (code: string) => void; onInvalid: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);
  const lastInvalid = useRef('');
  const asked = useRef(false);

  // QR 화면에 들어오면 권한이 없을 때 한 번 OS 권한 창을 바로 띄운다
  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  // 아직 묻기 전이거나 OS 권한 창이 떠 있는 동안에는 빈 칸만 둔다.
  // 권한 창 뒤에 앱 문구나 버튼이 보이면 사전 안내창으로 보일 수 있다(5.1.1(iv)).
  if (!permission || permission.status === 'undetermined') return <View style={styles.box} />;

  // 권한 창에서 거절한 뒤에만 보인다. 앱은 멈추지 않고 아이디 로그인으로 갈 수 있다.
  // iOS는 거절하면 다시 물을 수 없어서 설정 버튼만 나온다.
  if (!permission.granted) {
    return (
      <View style={[styles.box, styles.center]}>
        <Text style={styles.text}>
          카메라 권한이 꺼져 있어서 QR을 읽을 수 없어요. 아래 아이디로 로그인을 쓰거나, 설정에서 카메라를 켤 수 있어요.
        </Text>
        {permission.canAskAgain ? (
          <Button label="권한 다시 묻기" onPress={() => void requestPermission()} />
        ) : (
          <Button label="설정 열기" onPress={() => void Linking.openSettings()} />
        )}
      </View>
    );
  }

  return (
    <View style={styles.box}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={({ data }) => {
          if (handled.current) return;
          const code = parseAppConnectLink(data);
          if (code) {
            handled.current = true;
            onCode(code);
          } else if (lastInvalid.current !== data) {
            // 같은 잘못된 QR을 비추는 동안 안내를 계속 다시 띄우지 않는다
            lastInvalid.current = data;
            onInvalid();
          }
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: 20,
    width: '100%',
    aspectRatio: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.bg,
  },
  center: { alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  text: { fontSize: 13, color: colors.ink2, textAlign: 'center' },
});
