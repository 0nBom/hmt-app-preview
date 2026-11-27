import { Redirect } from 'expo-router';

import { isApiConfigured } from '@/lib/api/client';

/**
 * 시작 화면.
 * 서버가 연결돼 있으면 학교 계정 로그인(아이디·비밀번호 → 패스키)으로 보낸다.
 * 서버가 없으면 시연 모드로 직무 신청부터 시작한다.
 */
export default function StartScreen() {
  return <Redirect href={isApiConfigured ? '/login' : '/onboarding/role'} />;
}
