import { useCallback, useEffect, useRef, useState } from 'react';

import { normalizeStudentQuery, searchStudents, sortHits, type StudentHit } from './api';

/** 입력을 멈추고 이만큼 지나야 서버에 묻는다. 한 글자마다 요청이 나가지 않게 한다. */
const DEBOUNCE_MS = 250;

type Page = { q: string; hits: StudentHit[]; nextOffset: number | null; error?: Error; moreError?: Error };

/**
 * 서버 학생 찾기. 검색어를 멈추면 첫 쪽(50명)만 받고, 다음 쪽이 있으면 more() 로 이어 받는다.
 * 요청마다 번호를 매겨 가장 마지막 요청의 응답만 반영한다. 늦게 도착한 예전 검색어의 응답은 버린다.
 */
export function useStudentSearch(query: string) {
  const typed = normalizeStudentQuery(query);
  const [asked, setAsked] = useState(typed);
  const [page, setPage] = useState<Page | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const latest = useRef(0);

  // 입력이 멈출 때까지 기다렸다가 묻는다
  useEffect(() => {
    const timer = setTimeout(() => setAsked(typed), typed ? DEBOUNCE_MS : 0);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    const id = ++latest.current;
    if (!asked) return;
    searchStudents(asked).then(
      (r) => id === latest.current && setPage({ q: asked, hits: r.hits, nextOffset: r.nextOffset }),
      (error: Error) => id === latest.current && setPage({ q: asked, hits: [], nextOffset: null, error }),
    );
  }, [asked]);

  const current = page && page.q === asked && asked === typed ? page : null;

  const more = useCallback(() => {
    if (!current || current.nextOffset === null || loadingMore) return;
    const id = ++latest.current;
    const { q, nextOffset } = current;
    setLoadingMore(true);
    searchStudents(q, nextOffset)
      .then(
        (r) => {
          if (id !== latest.current) return;
          setPage((prev) =>
            prev && prev.q === q
              ? { q, hits: [...prev.hits, ...r.hits.filter((h) => !prev.hits.some((p) => p.id === h.id))], nextOffset: r.nextOffset }
              : prev,
          );
        },
        (moreError: Error) => {
          if (id === latest.current) setPage((prev) => (prev && prev.q === q ? { ...prev, moreError } : prev));
        },
      )
      .finally(() => setLoadingMore(false));
  }, [current, loadingMore]);

  return {
    /** 지금 검색어의 결과. 학년·반·번호 순 */
    hits: current ? sortHits(current.hits) : [],
    /** 지금 검색어의 첫 쪽을 기다리는 중(입력 멈춤 대기 포함) */
    loading: !!typed && !current,
    error: current?.error,
    moreError: current?.moreError,
    hasMore: current?.nextOffset != null,
    loadingMore: !!current && loadingMore,
    more,
  };
}
