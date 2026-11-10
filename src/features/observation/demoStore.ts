/**
 * 시연 모드(EXPO_PUBLIC_API_URL 없음)용 메모리 저장소.
 * 서버 응답과 같은 모양을 돌려주며, 앱을 다시 켜면 사라진다.
 */
import { ApiError } from '@/lib/api/client';
import type {
  ObservationEdit,
  ObservationInput,
  ObservationPage,
  ObservationRecord,
  Selection,
} from './api';
import { DEMO_CATALOG } from './catalog';

const EDIT_MS = 5 * 60 * 1000;
const byCode = new Map(DEMO_CATALOG.codes.map((c) => [c.code, c]));

function selections(codes: string[] = []): Selection[] {
  return codes
    .map((c) => byCode.get(c))
    .filter((c) => c != null)
    .map(({ code, category, label }) => ({ code, category, label }));
}

function seed(
  id: string,
  name: string,
  reference: string,
  createdAt: string,
  codes: string[],
  support: ObservationRecord['support_status'],
): ObservationRecord {
  const obs = selections(codes);
  return {
    id,
    student_id: `${id}-student`,
    student: { id: `${id}-student`, reference, display_name: name },
    category: obs[0]?.category ?? null,
    content: null,
    created_at: createdAt,
    version: 0,
    editable_until: new Date(Date.parse(createdAt) + EDIT_MS).toISOString(),
    can_edit: false,
    format: 'coded',
    observations: obs.filter((s) => s.category !== 'S'),
    strengths: obs.filter((s) => s.category === 'S'),
    intensity: null,
    location: null,
    memo: null,
    support_status: support,
  };
}

let records: ObservationRecord[] = [
  seed('demo-3', '이○○', '1-2', '2026-10-08T03:10:00.000Z', ['H01'], 'IN_SUPPORT'),
  seed('demo-2', '박○○', '2-4', '2026-09-29T05:20:00.000Z', ['H04'], 'IN_SUPPORT'),
  seed('demo-1', '최○○', '3-1', '2026-09-15T02:40:00.000Z', ['S04'], 'CLOSED'),
];
let seq = 0;

function withEditState(r: ObservationRecord): ObservationRecord {
  return { ...r, can_edit: Date.now() < Date.parse(r.editable_until) };
}

function apply(base: ObservationRecord, data: ObservationInput | ObservationEdit): ObservationRecord {
  if ('observation_codes' in data) {
    return {
      ...base,
      format: 'coded',
      category: byCode.get(data.observation_codes[0])?.category ?? null,
      content: null,
      observations: selections(data.observation_codes),
      strengths: selections(data.strength_codes),
      intensity: data.intensity ?? null,
      location: data.location ?? null,
      memo: data.memo ?? null,
    };
  }
  return {
    ...base,
    format: 'legacy',
    category: data.category,
    content: data.content,
    observations: [],
    strengths: [],
    intensity: null,
    location: null,
    memo: null,
  };
}

export function demoCreate(
  input: ObservationInput,
  info: { name: string; reference: string },
): ObservationRecord {
  const now = Date.now();
  const id = `demo-new-${++seq}`;
  const record = apply(
    {
      id,
      student_id: input.student_id,
      student: { id: input.student_id, reference: info.reference, display_name: info.name },
      category: null,
      content: null,
      created_at: new Date(now).toISOString(),
      version: 0,
      editable_until: new Date(now + EDIT_MS).toISOString(),
      can_edit: true,
      format: 'coded',
      observations: [],
      strengths: [],
      intensity: null,
      location: null,
      memo: null,
      support_status: null,
    },
    input,
  );
  records = [record, ...records];
  return withEditState(record);
}

export function demoGet(id: string): ObservationRecord {
  const r = records.find((x) => x.id === id);
  if (!r) throw new ApiError('NOT_FOUND', 404);
  return withEditState(r);
}

export function demoEdit(id: string, input: ObservationEdit): ObservationRecord {
  const current = demoGet(id);
  if (!current.can_edit) throw new ApiError('EDIT_WINDOW_CLOSED', 409);
  if (current.version !== input.version) throw new ApiError('RECORD_CHANGED', 409);
  const next = { ...apply(current, input), version: current.version + 1 };
  records = records.map((r) => (r.id === id ? next : r));
  return withEditState(next);
}

export function demoList(): ObservationPage {
  return { observations: records.map(withEditState), next_cursor: null, has_more: false };
}
