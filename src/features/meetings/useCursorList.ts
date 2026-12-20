import { useCallback, useRef, useState } from 'react';

import { useAsync } from '@/lib/useAsync';

import { isInvalidCursor } from './notifications';

export type CursorPage<T> = { items: T[]; next_cursor: string | null };

/**
 * before 커서로 이어 받는 목록 하나. 첫 페이지는 useAsync, 다음 페이지는 "더 보기"로 붙인다.
 * - 첫 페이지 실패와 다음 페이지 실패를 따로 둔다 (이미 받은 항목은 그대로 보여준다)
 * - 같은 id 는 한 번만 보여준다
 * - refresh 하면 붙인 페이지를 비우고, 늦게 도착한 이전 응답은 버린다
 * - 커서가 무효해지면(422) 첫 페이지부터 다시 받는다
 */
export function useCursorList<T extends { id: string }>(
  key: string | null,
  fetchPage: (cursor?: string) => Promise<CursorPage<T>>,
  errorMessage: (e: unknown) => string,
  moreErrorMessage: (e: unknown) => string,
) {
  const first = useAsync(key, () => fetchPage(), errorMessage);
  const [more, setMore] = useState<CursorPage<T> | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const generation = useRef(0);
  const busy = useRef(false);

  const { reload } = first;
  const refresh = useCallback(() => {
    generation.current += 1;
    busy.current = false;
    setMore(null);
    setLoadingMore(false);
    setMoreError(null);
    reload();
  }, [reload]);

  const ready = first.state === 'ready' ? first.data : null;
  const cursor = more ? more.next_cursor : (ready?.next_cursor ?? null);

  const items: T[] = [];
  if (ready) {
    const seen = new Set<string>();
    for (const item of [...ready.items, ...(more?.items ?? [])]) {
      if (seen.has(item.id)) continue;
      seen.add(item.id);
      items.push(item);
    }
  }

  const loadMore = () => {
    // 새로고침 중에는 첫 페이지가 바뀔 수 있으니 기다린다
    if (!cursor || busy.current || (first.state === 'ready' && first.refreshing)) return;
    busy.current = true;
    const gen = generation.current;
    setLoadingMore(true);
    setMoreError(null);
    fetchPage(cursor).then(
      (page) => {
        if (gen !== generation.current) return;
        busy.current = false;
        setMore((prev) => ({ items: [...(prev?.items ?? []), ...page.items], next_cursor: page.next_cursor }));
        setLoadingMore(false);
      },
      (e) => {
        if (gen !== generation.current) return;
        busy.current = false;
        if (isInvalidCursor(e)) {
          refresh();
          return;
        }
        setMoreError(moreErrorMessage(e));
        setLoadingMore(false);
      },
    );
  };

  return { first, items, hasMore: !!cursor, loadingMore, moreError, loadMore, refresh };
}
