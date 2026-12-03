/**
 * 이 기기에서 저장한 내 관찰 기록의 ID 목록.
 *
 * 서버에는 '내가 쓴 기록 목록' API 가 없다(작성자 정보를 숨기는 설계, GET /api/observations 는 405).
 * 그래서 저장에 성공한 기록의 ID와 저장 시각만 계정별로 기기에 남기고, 내용은 열 때마다
 * GET /api/observations/{id} 로 서버에서 다시 받는다. 열람 권한은 서버가 그때그때 판단한다.
 * 학생 이름·메모 같은 내용은 기기에 남기지 않는다.
 *
 * 네이티브는 expo-secure-store(값 하나가 2KB 안팎이어야 해서 최근 30건만), 웹은 localStorage.
 */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

/** 목록 화면이 '최근 30일'을 보여 준다 */
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 30;

export type MyRecordEntry = { id: string; at: string };

const keyFor = (userId: string) => `hmt.my-observations.${userId.replace(/[^A-Za-z0-9._-]/g, '')}`;

async function readRaw(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }
  return SecureStore.getItemAsync(key);
}

async function writeRaw(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // 저장소를 쓸 수 없으면 이번 세션 동안만 목록이 없다
    }
    return;
  }
  await SecureStore.setItemAsync(key, value);
}

function fresh(entries: MyRecordEntry[]): MyRecordEntry[] {
  const since = Date.now() - KEEP_MS;
  const seen = new Set<string>();
  return entries
    .filter((e) => typeof e?.id === 'string' && Date.parse(e.at) >= since)
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .filter((e) => !seen.has(e.id) && (seen.add(e.id), true))
    .slice(0, MAX_ENTRIES);
}

/** 최신순. 30일이 지난 기록은 빠진다. */
export async function listMyRecordIds(userId: string): Promise<MyRecordEntry[]> {
  try {
    const raw = await readRaw(keyFor(userId));
    return raw ? fresh(JSON.parse(raw) as MyRecordEntry[]) : [];
  } catch {
    return [];
  }
}

export async function rememberMyRecord(userId: string, entry: MyRecordEntry): Promise<void> {
  try {
    const next = fresh([entry, ...(await listMyRecordIds(userId))]);
    await writeRaw(keyFor(userId), JSON.stringify(next));
  } catch {
    // 기록 저장은 이미 끝났다. 목록에 못 남겨도 저장을 실패로 보이지 않는다
  }
}
