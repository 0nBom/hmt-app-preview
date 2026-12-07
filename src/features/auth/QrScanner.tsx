import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

import { parseAppConnectLink } from './appLink';

/**
 * 카메라 권한을 묻는 안내창. 허용하면 OS 권한 창을 띄우고, 허락되면 바로 카메라가 켜진다.
 * 전에 거절해 다시 물을 수 없으면 설정으로 보낸다.
 */
function askCamera(canAskAgain: boolean, request: () => Promise<unknown>) {
  if (canAskAgain) {
    Alert.alert('카메라를 쓸게요', '웹에 뜬 QR을 읽으려면 카메라가 필요해요. 사진이나 영상은 저장하지 않아요.', [
      { text: '나중에', style: 'cancel' },
      { text: '허용', onPress: () => void request() },
    ]);
  } else {
    Alert.alert('카메라 권한이 꺼져 있어요', '설정에서 카메라를 허용하면 QR을 읽을 수 있어요.', [
      { text: '닫기', style: 'cancel' },
      { text: '설정 열기', onPress: () => void Linking.openSettings() },
    ]);
  }
}

/** 웹 "앱 연결" QR을 한 번 읽으면 onCode 를 부른다. 같은 QR을 여러 번 읽어도 한 번만 넘긴다. */
export function QrScanner({ onCode, onInvalid }: { onCode: (code: string) => void; onInvalid: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);
  const lastInvalid = useRef('');
  const asked = useRef(false);

  // QR 화면에 들어오면 권한이 없을 때 한 번 바로 묻는다
  useEffect(() => {
    if (!permission || permission.granted || asked.current) return;
    asked.current = true;
    askCamera(permission.canAskAgain, requestPermission);
  }, [permission, requestPermission]);

  if (!permission) return <View style={styles.box} />;

  // "나중에"를 눌렀을 때만 보인다
  if (!permission.granted) {
    return (
      <View style={[styles.box, styles.center]}>
        <Text style={styles.text}>QR을 읽으려면 카메라 권한이 필요해요.</Text>
        <Button label="카메라 켜기" onPress={() => askCamera(permission.canAskAgain, requestPermission)} />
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
