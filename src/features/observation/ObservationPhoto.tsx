import { CameraView, useCameraPermissions } from 'expo-camera';
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, Modal, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button, LinkButton } from '@/components/Button';
import { Text } from '@/components/Text';
import { colors, radius } from '@/constants/theme';
import { observationPhotoPath, type ObservationRecord } from './api';
import { PHOTO_GUIDE, photoProblem, useObservationPhoto, type PickedPhoto } from './photo';

type PhotoRef = Pick<ObservationRecord, 'id' | 'has_photo' | 'photo_id'>;

/** 관찰 기록에 붙은 사진. 권한이 없을 때와 불러오지 못했을 때를 나눠 보여준다 */
export function ObservationPhotoView({ record }: { record: PhotoRef }) {
  const photo = useObservationPhoto(record);
  if (photo.state === 'idle') return null;
  if (photo.state === 'loading') {
    return (
      <View style={[styles.frame, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }
  if (photo.state === 'error') {
    const forbidden = photo.photoError?.kind === 'forbidden';
    return (
      <View style={[styles.frame, styles.center, styles.errorFrame]} accessibilityRole="alert">
        <Text style={styles.errorText}>{photo.message}</Text>
        {!forbidden && <LinkButton label="다시 불러오기" onPress={photo.reload} />}
      </View>
    );
  }
  return (
    <View style={styles.frame}>
      <Image
        source={{ uri: photo.data }}
        style={StyleSheet.absoluteFill}
        contentFit="contain"
        cachePolicy="none"
        accessibilityLabel="관찰 사진"
      />
    </View>
  );
}

/**
 * 관찰 사진 입력.
 * value: undefined = 그대로 두기(고치기에서 사진 키를 보내지 않음), null = 붙어 있던 사진 지우기, 값 = 새 사진.
 */
export function PhotoField({
  initial,
  value,
  onChange,
}: {
  initial: PhotoRef | null;
  value: PickedPhoto | null | undefined;
  onChange: (v: PickedPhoto | null | undefined) => void;
}) {
  const [camera, setCamera] = useState(false);
  const existing = !!initial && !!observationPhotoPath(initial);

  let body;
  if (value) {
    body = (
      <>
        <View style={styles.frame}>
          <Image source={{ uri: value.uri }} style={StyleSheet.absoluteFill} contentFit="contain" accessibilityLabel="붙일 사진" />
        </View>
        <View style={styles.actions}>
          <LinkButton label="다시 찍기" onPress={() => setCamera(true)} />
          {/* 새로 찍은 사진만 빼고 원래 상태(있던 사진 유지 또는 사진 없음)로 돌아간다 */}
          <LinkButton label="사진 빼기" onPress={() => onChange(undefined)} />
        </View>
      </>
    );
  } else if (value === undefined && existing) {
    body = (
      <>
        <ObservationPhotoView record={initial!} />
        <View style={styles.actions}>
          <LinkButton label="다른 사진으로 바꾸기" onPress={() => setCamera(true)} />
          <LinkButton label="사진 지우기" onPress={() => onChange(null)} />
        </View>
      </>
    );
  } else {
    body = (
      <>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="관찰 사진 찍기, 선택"
          onPress={() => setCamera(true)}
          style={({ pressed }) => [styles.add, pressed && styles.addPressed]}
        >
          <Text style={styles.addLabel}>＋ 사진 찍기 (선택)</Text>
        </Pressable>
        {value === null && (
          <View style={styles.actions}>
            <Text style={styles.removed}>저장하면 붙어 있던 사진이 지워져요.</Text>
            <LinkButton label="되돌리기" onPress={() => onChange(undefined)} />
          </View>
        )}
      </>
    );
  }

  return (
    <View>
      {body}
      <Text style={styles.guide}>{PHOTO_GUIDE}</Text>
      <CameraSheet
        visible={camera}
        onClose={() => setCamera(false)}
        onPicked={(p) => {
          setCamera(false);
          onChange(p);
        }}
      />
    </View>
  );
}

/**
 * 관찰 장면을 한 장 찍는다. 학생 증명사진·사례회의 사진과는 쓰임이 달라 따로 둔다.
 * 카메라 권한은 QR 스캐너처럼 OS 권한 창으로 바로 묻고, 거절했을 때만 설정으로 가는 버튼을 보여준다.
 */
function CameraSheet({
  visible,
  onClose,
  onPicked,
}: {
  visible: boolean;
  onClose: () => void;
  onPicked: (p: PickedPhoto) => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const ref = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const asked = useRef(false);

  // 열릴 때 권한이 없으면 한 번 OS 권한 창을 바로 띄운다
  useEffect(() => {
    if (!visible) {
      asked.current = false;
      return;
    }
    if (!permission || permission.granted || !permission.canAskAgain || asked.current) return;
    asked.current = true;
    void requestPermission();
  }, [visible, permission, requestPermission]);

  const close = () => {
    setProblem(null);
    onClose();
  };

  const shoot = async () => {
    if (busy || !ref.current) return;
    setBusy(true);
    setProblem(null);
    try {
      // 서버가 1200px JPEG로 줄여 저장하므로 품질을 조금 낮춰 4MB 안에 들게 한다
      const shot = await ref.current.takePictureAsync({ quality: 0.7, base64: true, exif: false });
      const picked: PickedPhoto = {
        mime: 'image/jpeg',
        content_base64: shot.base64 ?? '',
        uri: shot.uri,
        width: shot.width,
        height: shot.height,
      };
      const why = photoProblem(picked);
      if (why) setProblem(why);
      else {
        setProblem(null);
        onPicked(picked);
      }
    } catch {
      setProblem('사진을 찍지 못했어요. 다시 시도해주세요.');
    } finally {
      setBusy(false);
    }
  };

  let body;
  if (!permission || permission.status === 'undetermined') {
    body = <View style={styles.flex} />;
  } else if (!permission.granted) {
    body = (
      <View style={[styles.flex, styles.center, styles.pad]}>
        <Text style={styles.cameraText}>
          카메라 권한이 꺼져 있어서 사진을 찍을 수 없어요. 사진 없이 저장하거나, 설정에서 카메라를 켤 수 있어요.
        </Text>
        {permission.canAskAgain ? (
          <Button label="권한 다시 묻기" onPress={() => void requestPermission()} />
        ) : (
          <Button label="설정 열기" onPress={() => void Linking.openSettings()} />
        )}
      </View>
    );
  } else {
    body = <CameraView ref={ref} style={styles.flex} facing="back" />;
  }

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={close}>
      <SafeAreaView style={styles.sheet} edges={['top', 'bottom']}>
        {body}
        <View style={styles.bar}>
          {problem && (
            <Text style={styles.problem} accessibilityRole="alert">
              {problem}
            </Text>
          )}
          <View style={styles.barRow}>
            <Pressable accessibilityRole="button" onPress={close} hitSlop={8} style={styles.barSide}>
              <Text style={styles.barLabel}>취소</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="사진 찍기"
              accessibilityState={{ disabled: busy || !permission?.granted }}
              disabled={busy || !permission?.granted}
              onPress={() => void shoot()}
              style={({ pressed }) => [styles.shutter, pressed && styles.shutterPressed]}
            >
              {busy ? <ActivityIndicator color={colors.ink} /> : <View style={styles.shutterInner} />}
            </Pressable>
            <View style={styles.barSide} />
          </View>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 8 },
  pad: { padding: 24, gap: 14 },

  frame: {
    width: '100%',
    height: 200,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.photoBg,
  },
  errorFrame: { padding: 12 },
  errorText: { fontSize: 12.5, color: colors.danger, textAlign: 'center' },

  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 2 },
  removed: { flex: 1, fontSize: 12, color: colors.danger },

  add: {
    height: 40,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addPressed: { backgroundColor: colors.bg },
  addLabel: { fontSize: 13.5, fontWeight: '700', color: colors.ink2 },
  guide: { fontSize: 11, color: colors.ink3, marginTop: 6, lineHeight: 16 },

  sheet: { flex: 1, backgroundColor: colors.scannerBg },
  cameraText: { fontSize: 13.5, color: '#fff', textAlign: 'center', lineHeight: 20 },
  bar: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 8, gap: 10 },
  problem: { fontSize: 13, color: '#FFB4AA', textAlign: 'center' },
  barRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  barSide: { width: 64 },
  barLabel: { fontSize: 15, fontWeight: '700', color: '#fff' },
  shutter: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterPressed: { transform: [{ scale: 0.95 }] },
  shutterInner: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#fff' },
});
