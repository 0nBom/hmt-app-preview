import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

import { Text } from '@/components/Text';
import { colors } from '@/constants/theme';

export type ScanState = 'idle' | 'scanning' | 'success';

const FRAME = 92;

/**
 * 시안용 QR 뷰파인더.
 * 실제 구현 시 expo-camera 의 CameraView + onBarcodeScanned 로 교체한다.
 */
export function QrScanner({ state }: { state: ScanState }) {
  const [line] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (state !== 'scanning') {
      line.stopAnimation();
      line.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(line, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(line, { toValue: 0, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [state, line]);

  const translateY = line.interpolate({ inputRange: [0, 1], outputRange: [4, FRAME - 10] });
  const success = state === 'success';

  return (
    <View style={styles.box}>
      <View style={[styles.frame, success && styles.frameSuccess]}>
        {state === 'scanning' && <Animated.View style={[styles.line, { transform: [{ translateY }] }]} />}
      </View>
      <Text style={styles.caption}>QR은 2분 뒤 만료돼요. 새로고침은 PC에서 할 수 있어요.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    marginTop: 12,
    height: 200,
    borderRadius: 6,
    backgroundColor: colors.scannerBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    width: FRAME,
    height: FRAME,
    marginTop: -18,
    borderWidth: 2,
    borderColor: colors.scannerAccent,
    borderRadius: 8,
    overflow: 'hidden',
  },
  frameSuccess: {
    borderColor: colors.scannerSuccess,
    backgroundColor: 'rgba(95,211,155,0.12)',
  },
  line: {
    position: 'absolute',
    left: 6,
    right: 6,
    height: 2,
    backgroundColor: colors.scannerAccent,
  },
  caption: {
    position: 'absolute',
    bottom: 14,
    fontSize: 11,
    color: '#DFE5E3',
  },
});
