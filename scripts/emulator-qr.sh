#!/bin/sh
# 실기기 없이 웹 "앱 연결" QR로 Android 에뮬레이터 앱에 로그인한다.
# 스크린샷 속 QR을 macOS(CoreImage)가 읽고, 그 링크를 adb 로 앱에 넘긴다.
# 폰 기본 카메라로 QR을 찍어 앱이 열리는 것과 같은 경로(+native-intent)로 들어간다.
#
# 사용법
#   1. 웹에서 "앱 연결"을 눌러 QR을 띄우고 Cmd+Shift+4 로 QR 부분을 찍는다.
#   2. sh scripts/emulator-qr.sh            → 가장 최근 스크린샷(PNG)의 QR을 앱에 넘긴다
#      sh scripts/emulator-qr.sh qr.png     → 그 이미지의 QR을 넘긴다
# 웹 QR은 2분 뒤 만료되니 찍은 뒤 바로 실행한다. 코드는 비밀값이라 화면에 다 찍지 않는다.
set -e

PACKAGE="kr.onbom.hmt"
ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
[ -x "$ADB" ] || ADB=adb

IMG="$1"
if [ -z "$IMG" ]; then
  DIR=$(defaults read com.apple.screencapture location 2>/dev/null || echo "$HOME/Desktop")
  DIR=$(eval echo "$DIR")
  IMG=$(ls -t "$DIR"/*.png 2>/dev/null | head -1)
  if [ -z "$IMG" ]; then
    echo "$DIR 에 PNG 스크린샷이 없어요. 웹 QR을 Cmd+Shift+4 로 찍거나 이미지 경로를 넣어주세요." >&2
    exit 1
  fi
fi
[ -f "$IMG" ] || { echo "이미지를 찾을 수 없어요: $IMG" >&2; exit 1; }

READER=$(mktemp -t hmt-qr).swift
trap 'rm -f "$READER"' EXIT
cat > "$READER" <<'SWIFT'
import CoreImage
import Foundation
let url = URL(fileURLWithPath: CommandLine.arguments[1])
guard let image = CIImage(contentsOf: url),
      let detector = CIDetector(ofType: CIDetectorTypeQRCode, context: nil,
                                options: [CIDetectorAccuracy: CIDetectorAccuracyHigh]) else { exit(2) }
let found = detector.features(in: image).compactMap { ($0 as? CIQRCodeFeature)?.messageString }
guard let first = found.first else { exit(1) }
print(first)
SWIFT

echo "QR 읽는 중: $(basename "$IMG")"
LINK=$(swift "$READER" "$IMG" 2>/dev/null) || {
  echo "이미지에서 QR을 찾지 못했어요. QR 전체가 보이게 다시 찍어주세요." >&2
  exit 1
}
case "$LINK" in
  https://*/app/connect*\#code=*) ;;
  *) echo "학맞통 앱 연결 QR이 아니에요." >&2; exit 1 ;;
esac

# adb shell 은 폰 안의 셸이 한 번 더 해석하므로 링크를 작은따옴표로 감싼다(# 뒤가 잘리지 않게)
"$ADB" shell "am start -a android.intent.action.VIEW -p $PACKAGE -d '$LINK'" >/dev/null
echo "앱에 넘겼어요: $(echo "$LINK" | sed -E 's/(code=.{4}).*/\1…/')"
echo "에뮬레이터에서 연결이 끝나면 홈으로 들어가요."
