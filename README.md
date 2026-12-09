# hmt-app-preview
학생맞춤통합지원플랫폼 앱 시안 레포지토리 입니다.

Expo(React Native) + TypeScript + Expo Router

## 실행

```bash
npm install
npm start        # Expo Go(QR) / i / a
npm run web      # 브라우저 미리보기
npm run typecheck
```

## 구조

```
src/
  app/                    # 라우트 (Expo Router)
    index.tsx             # 기기 등록 (QR)
    onboarding/role.tsx   # 1/3 직무 신청
    onboarding/contact.tsx# 2/3 위기 알림 연락처
    onboarding/pending.tsx# 3/3 승인 대기
    unlock.tsx            # 앱 잠금 해제
  components/             # 공통 UI (Button, Screen, TextField …)
  constants/              # 테마 색상, 직무 목록
  features/onboarding/    # 온보딩 상태(Context)와 전용 컴포넌트
```
