import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';

import { Button } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';

/**
 * 웹 로그인 화면의 기기 등록 QR (POST /api/devices/registration-code 의 registration_code).
 * 웹은 코드 원문(43자)을 QR에 담는다. JSON {"registration_code": "..."} 도 받는다.
 * 코드는 URL 쿼리에 넣지 않는다(서버 규칙).
 */
export function parseRegistrationQr(data: string): string | null {
  const raw = data.trim();
  if (/^[A-Za-z0-9_-]{43}$/.test(raw)) return raw;
  try {
    const code = (JSON.parse(raw) as { registration_code?: unknown }).registration_code;
    return typeof code === 'string' && /^[A-Za-z0-9_-]{43}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

/** QR을 한 번 읽으면 onCode 를 부른다. 같은 QR을 여러 번 읽어도 한 번만 넘긴다. */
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
          const code = parseRegistrationQr(data);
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
