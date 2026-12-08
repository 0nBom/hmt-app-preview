import { Redirect } from 'expo-router';

/**
 * 시작 화면. 서버 연결 여부와 상관없이 항상 학교 계정 로그인부터 시작한다.
 * 서버가 없으면(시연 모드) 로그인 화면이 패스키 없이 아이디·비밀번호만 받고 잠금 해제로 넘긴다.
 * 직무는 관리자가 계정을 발급할 때 정하므로 앱에는 직무 선택 단계가 없다.
 */
export default function StartScreen() {
  return <Redirect href="/login" />;
}
