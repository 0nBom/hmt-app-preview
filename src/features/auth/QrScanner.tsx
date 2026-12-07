import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

import { parseAppConnectLink } from './appLink';

/** 웹 "앱 연결" QR을 한 번 읽으면 onCode 를 부른다. 같은 QR을 여러 번 읽어도 한 번만 넘긴다. */
export function QrScanner({ onCode, onInvalid }: { onCode: (code: string) => void; onInvalid: () => void }) {
  const [permission, requestPermission] = useCameraPermissions();
  const handled = useRef(false);
  const lastInvalid = useRef('');

  if (!permission) return <View style={styles.box} />;

  if (!permission.granted) {
    return (
      <View style={[styles.box, styles.center]}>
        <Text style={styles.text}>QR을 읽으려면 카메라 권한이 필요해요.</Text>
        {permission.canAskAgain ? (
          <Button label="카메라 허용" onPress={requestPermission} />
        ) : (
          <Button label="설정 열기" onPress={() => Linking.openSettings()} />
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
