import { ApiError } from '@/lib/api/client';

const MESSAGES: Record<string, string> = {
  // 회의 결정: 학생 개인 정보는 교내망 안에서만 연다
  CAMPUS_NETWORK_REQUIRED: '학교망에 연결해야 학생 정보를 볼 수 있어요.',
  APP_DEVICE_REQUIRED: '등록된 앱 기기에서만 학생 정보를 볼 수 있어요.',
  FORBIDDEN: '학생 목록을 볼 수 있는 권한이 없어요. 학교 관리자에게 확인해주세요.',
  RATE_LIMITED: '요청이 너무 많아요. 잠시 후 다시 시도해주세요.',
  AUTH_SERVICE_UNAVAILABLE: '서버를 쓸 수 없어요. 잠시 후 다시 시도해주세요.',
  NETWORK_ERROR: '서버에 연결할 수 없어요. 네트워크를 확인해주세요.',
  TIMEOUT: '응답이 늦어요. 잠시 후 다시 시도해주세요.',
};

/** 학생 찾기·반 사진·검색 화면의 불러오기 오류 문구 */
export function studentErrorMessage(e: unknown, fallback: string): string {
  return (e instanceof ApiError && MESSAGES[e.code]) || fallback;
}
