import { useEffect, useState } from 'react';

import type { ObservationRecord } from './api';

/**
 * 고칠 수 있는 남은 시간(초). 고칠 수 없으면 0.
 * 서버가 준 editable_until 을 기준으로 1초마다 다시 센다. 기기 시계가 늦어
 * 시간이 남아 보여도 서버가 EDIT_WINDOW_CLOSED 로 막으므로 화면 표시용으로만 쓴다.
 */
export function useEditCountdown(record: ObservationRecord | null | undefined): number {
  const deadline = record?.can_edit ? Date.parse(record.editable_until) : 0;
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!deadline) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const t = Date.now();
      setNow(t);
      if (t >= deadline) clearInterval(timer);
    };
    // 마운트 뒤 기록이 바뀌었을 수도 있으니 바로 한 번 맞추고 1초마다 센다
    const first = setTimeout(tick, 0);
    timer = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [deadline]);

  return deadline ? Math.max(0, Math.ceil((deadline - now) / 1000)) : 0;
}

/** 272 → "4:32" */
export function formatLeft(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
