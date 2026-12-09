#!/bin/sh
# 켜져 있는 iOS 시뮬레이터에 원격 푸시와 같은 모양의 알림을 보낸다 (Apple 계정·토큰 불필요).
# 사용법: npm run push:ios-sim -- [crisis|meeting]
#   npm run push:ios-sim                 → 위기 알림 (누르면 받은 위기 알림함)
#   npm run push:ios-sim -- meeting      → 회의 소집 (누르면 회의 목록)
# 서버 푸시처럼 data 에는 type 만 담는다(알림 ID·학생 정보 없음). 앱은 type 으로 목록 화면을 연다
# (src/features/notifications/routes.ts). 목록 내용은 로그인한 계정으로 서버에서 받는다.
# expo-notifications 는 원격 알림의 data 를 "body" 키에서 읽는다 (Expo 푸시 서버와 같은 모양).
set -e

BUNDLE_ID="kr.onbom.hmt"
KIND="${1:-crisis}"

case "$KIND" in
  crisis)
    TITLE="위기 신호가 접수됐어요"
    BODY="눌러서 확인해 주세요."
    DATA='{"type":"crisis_alert"}'
    ;;
  meeting)
    TITLE="회의 소집이 있어요"
    BODY="일시와 장소를 확인해 주세요."
    DATA='{"type":"meeting_convocation"}'
    ;;
  *)
    echo "알 수 없는 종류: $KIND (crisis 또는 meeting)" >&2
    exit 1
    ;;
esac

xcrun simctl push booted "$BUNDLE_ID" - <<EOF
{
  "aps": { "alert": { "title": "$TITLE", "body": "$BODY" }, "sound": "default" },
  "body": $DATA
}
EOF
