import { ApiError, apiGetDataUri } from '@/lib/api/client';
import { useAsync } from '@/lib/useAsync';
import { observationPhotoPath, type ObservationPhotoUpload, type ObservationRecord } from './api';

/** 서버 기준: JPEG·PNG 원본 4 MiB, 2천만 화소 이하 (hmt-backend ObservationPhoto) */
export const PHOTO_LIMITS = { bytes: 4 * 1024 * 1024, pixels: 20_000_000 } as const;
export const PHOTO_GUIDE = 'JPEG·PNG 한 장, 4MB·2천만 화소까지 붙일 수 있어요. 사진 없이도 저장돼요.';

/** 이번에 찍은(고른) 사진. 저장하기 전까지 기기 메모리에만 있다 */
export type PickedPhoto = ObservationPhotoUpload & { uri: string; width: number; height: number };

/** 표준 Base64 길이로 원본 바이트 수를 센다 */
function base64Bytes(b64: string): number {
  const pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.floor((b64.length * 3) / 4) - pad;
}

/** 서버가 받지 않을 사진이면 안내 문구를, 괜찮으면 null 을 돌려준다 */
export function photoProblem(p: { mime: string; content_base64: string; width: number; height: number }): string | null {
  if (p.mime !== 'image/jpeg' && p.mime !== 'image/png') return 'JPEG나 PNG 사진만 붙일 수 있어요.';
  if (!p.content_base64) return '사진을 읽지 못했어요. 다시 찍어주세요.';
  if (base64Bytes(p.content_base64) > PHOTO_LIMITS.bytes) return '사진이 4MB를 넘어요. 다시 찍어주세요.';
  if (p.width * p.height > PHOTO_LIMITS.pixels) return '사진이 2천만 화소를 넘어요. 다시 찍어주세요.';
  return null;
}

/** 첨부 사진 불러오기 결과. 권한 거절(403)과 그 밖의 조회 실패를 나눠 안내한다 */
export type PhotoLoadError = { kind: 'forbidden' | 'failed'; message: string };

function photoError(e: unknown): PhotoLoadError {
  if (e instanceof ApiError && e.status === 403) {
    return {
      kind: 'forbidden',
      message:
        e.code === 'CAMPUS_NETWORK_REQUIRED'
          ? '학교망에 연결해야 사진을 볼 수 있어요.'
          : '이 사진을 볼 권한이 없어요.',
    };
  }
  if (e instanceof ApiError && e.status === 404) return { kind: 'failed', message: '사진을 찾지 못했어요. 지워졌을 수 있어요.' };
  return { kind: 'failed', message: '사진을 불러오지 못했어요.' };
}

/**
 * GET /api/observations/{id}/photos/{photo_id} — 세션 쿠키로 받아 data: URI 로 바꾼다(디스크에 남기지 않음).
 * 볼 수 있는 사진이 없으면 idle.
 */
export function useObservationPhoto(record: Pick<ObservationRecord, 'id' | 'has_photo' | 'photo_id'>) {
  const path = observationPhotoPath(record);
  const result = useAsync(path, () => apiGetDataUri(path!), (e) => photoError(e).message);
  return { ...result, photoError: result.state === 'error' ? photoError(result.error) : null };
}
