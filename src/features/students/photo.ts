import { useEffect, useState } from 'react';

import { apiGetDataUri, onSessionReset } from '@/lib/api/client';
import { findStudentPhotoPath } from './api';

/**
 * 학생 사진 (GET /api/students/{id}/photos/{photo_id}).
 * 세션 쿠키가 있어야 받을 수 있어 직접 받아 data: URI 로 바꾼다. 기기 디스크에는 남기지 않고 메모리에만 둔다.
 * 같은 사진을 여러 화면에서 다시 받지 않도록 계정이 바뀔 때까지 들고 있는다.
 */
const cache = new Map<string, Promise<string | null>>();
onSessionReset(() => cache.clear());

function loadPhoto(path: string): Promise<string | null> {
  let p = cache.get(path);
  if (!p) {
    // 사진이 지워졌거나 권한이 없으면 404. 그때는 기본 그림을 보여준다
    p = apiGetDataUri(path).catch(() => {
      cache.delete(path);
      return null;
    });
    cache.set(path, p);
  }
  return p;
}

/** 사진 경로로 사진을 받는다. 받는 중이거나 없으면 null */
export function useStudentPhoto(path: string | null | undefined): string | null {
  const [result, setResult] = useState<{ path: string; uri: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    loadPhoto(path).then((uri) => alive && setResult({ path, uri }));
    return () => {
      alive = false;
    };
  }, [path]);
  return path && result?.path === path ? result.uri : null;
}

/** 학생 id 만 알 때: 학생 목록에서 사진 경로를 찾아 받는다 */
export function useStudentPhotoById(id: string | undefined): string | null {
  const [found, setFound] = useState<{ id: string; path: string | null } | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    findStudentPhotoPath(id)
      .catch(() => null)
      .then((path) => alive && setFound({ id, path }));
    return () => {
      alive = false;
    };
  }, [id]);
  // 다른 학생으로 바뀐 직후 이전 학생의 사진이 보이지 않게 한다
  return useStudentPhoto(found && found.id === id ? found.path : null);
}
