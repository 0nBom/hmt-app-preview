import { Redirect } from 'expo-router';

/** 시작 화면. 항상 학교 계정 로그인부터 시작한다(남은 세션이 있으면 로그인 화면이 이어서 들어간다). */
export default function StartScreen() {
  return <Redirect href="/login" />;
}
