import { useEffect, useState } from 'react';

import { apiGetImage, onSessionReset } from '@/lib/api/client';
import { useAuth } from './AuthContext';

/**
 * 내 학교 교표 (GET /api/schools/{school_id}/logo). 웹 프로필과 같은 이미지다.
 * 서버는 NEIS 교표를 원본 형식(PNG/JPEG/GIF/WEBP/SVG)으로 주고, 교표가 없으면 404 다. 그때는 기본 아이콘을 쓴다.
 * 세션 쿠키가 있어야 받을 수 있어 직접 받아 메모리에만 둔다. 계정이 바뀌면 다시 받는다.
 */
export type SchoolLogo = { svg: string } | { uri: string };

const cache = new Map<string, Promise<SchoolLogo | null>>();
onSessionReset(() => cache.clear());

function loadLogo(schoolId: string): Promise<SchoolLogo | null> {
  let p = cache.get(schoolId);
  if (!p) {
    p = apiGetImage(`/api/schools/${encodeURIComponent(schoolId)}/logo`).catch(() => {
      // 404(교표 없음)는 그대로 null 로 두고, 네트워크 오류 등은 다음에 다시 받는다
      cache.delete(schoolId);
      return null;
    });
    cache.set(schoolId, p);
  }
  return p;
}

/** 로그인한 계정 학교의 교표. 받는 중이거나 없으면 null */
export function useMySchoolLogo(): SchoolLogo | null {
  const { me } = useAuth();
  const schoolId = me?.school_id;
  const [result, setResult] = useState<{ schoolId: string; logo: SchoolLogo | null } | null>(null);
  useEffect(() => {
    if (!schoolId) return;
    let alive = true;
    loadLogo(schoolId).then((logo) => alive && setResult({ schoolId, logo }));
    return () => {
      alive = false;
    };
  }, [schoolId]);
  return schoolId && result?.schoolId === schoolId ? result.logo : null;
}
