import { useEffect, useState } from 'react';

import { apiGetImage, onSessionReset } from '@/lib/api/client';
import { useAuth } from './AuthContext';

/**
 * 내 학교 교표 (GET /api/schools/{school_id}/logo). 웹 프로필과 같은 이미지다.
 * 서버는 NEIS 교표를 원본 형식(PNG/JPEG/GIF/WEBP/SVG)으로 주고, 교표가 없으면 404 다. 그때는 기본 아이콘을 쓴다.
 * thumbnail=true 면 래스터 교표는 긴 변 96px WebP 로 줄여 주고, SVG·줄여도 작아지지 않는 교표는 원본 그대로 준다.
 * 세션 쿠키가 있어야 받을 수 있어 직접 받아 메모리에만 둔다. 계정이 바뀌면 다시 받는다.
 */
export type SchoolLogo = { svg: string } | { uri: string };

const cache = new Map<string, Promise<SchoolLogo | null>>();
onSessionReset(() => cache.clear());

function loadLogo(schoolId: string): Promise<SchoolLogo | null> {
  let p = cache.get(schoolId);
  if (!p) {
    // 머리말의 작은 아이콘(34pt)에만 쓰므로 축소본(긴 변 최대 96px WebP)을 받는다.
    // SVG 교표는 서버가 thumbnail=true 여도 원본 SVG 를 그대로 주고, apiGetImage 가 Content-Type 을 보고 SvgXml 용 글자로 돌려준다.
    p = apiGetImage(`/api/schools/${encodeURIComponent(schoolId)}/logo?thumbnail=true`).catch(() => {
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
