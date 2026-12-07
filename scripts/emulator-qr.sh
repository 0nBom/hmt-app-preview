#!/bin/sh
# Android 에뮬레이터 뒷카메라(가상 장면)의 벽과 탁자에 QR 이미지를 붙인다. 실기기 없이 앱 QR 연결을 시험할 때 쓴다.
#
# 사용법
#   sh scripts/emulator-qr.sh            → 가장 최근 스크린샷(PNG)을 붙인다 (웹 QR을 Cmd+Shift+4 로 찍은 직후)
#   sh scripts/emulator-qr.sh qr.png     → 그 이미지를 붙인다
#   sh scripts/emulator-qr.sh --reset    → 기본 그림으로 되돌린다
#
# 그다음 앱 QR 화면에서 에뮬레이터 창을 누른 채 Option 키를 누르고 마우스·WASD 로 벽(또는 탁자)을 비춘다.
# 웹 QR은 2분 뒤 만료되니 찍은 뒤 바로 한다.
# 에뮬레이터 설정에서 뒷카메라가 VirtualScene 이어야 한다 (AVD 의 hw.camera.back=virtualscene).
set -e

ADB="${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb"
[ -x "$ADB" ] || ADB=adb

if [ "$1" = "--reset" ]; then
  "$ADB" emu virtualscene-image wall >/dev/null
  "$ADB" emu virtualscene-image table >/dev/null
  echo "가상 장면 그림을 기본으로 되돌렸어요."
  exit 0
fi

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
case "$IMG" in /*) ;; *) IMG="$PWD/$IMG" ;; esac

"$ADB" emu virtualscene-image wall "$IMG" >/dev/null
"$ADB" emu virtualscene-image table "$IMG" >/dev/null
echo "붙였어요: $IMG"
echo "앱 QR 화면에서 에뮬레이터 창을 누른 채 Option 키를 누르고 마우스·WASD 로 벽이나 탁자를 비춰주세요."
