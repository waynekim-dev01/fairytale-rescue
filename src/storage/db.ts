import type { PlayLog } from './log-format';

/**
 * 기기 안 저장 (설계안 10절): 브라우저 안 데이터베이스(IndexedDB) "fairytale-rescue".
 * - logs: 플레이 기록 (세션마다 한 줄, 이름 = session_id)
 * - kv: 저장 데이터(save_version·형 메뉴 설정)
 * 저장이 안 되는 브라우저면 조용히 넘어간다 (게임은 계속된다).
 */
const DB_NAME = 'fairytale-rescue';
const DB_VERSION = 1;

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (opening) return opening;
  opening = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null);
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('logs'))
        db.createObjectStore('logs', { keyPath: 'session_id' });
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(null);
    req.onblocked = () => resolve(null);
  });
  return opening;
}

async function run<T>(
  store: 'logs' | 'kv',
  mode: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T | undefined> {
  const db = await open();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const req = fn(db.transaction(store, mode).objectStore(store));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

export async function putLog(log: PlayLog): Promise<void> {
  await run('logs', 'readwrite', (s) => s.put(log));
}

export async function getLogs(): Promise<PlayLog[]> {
  return ((await run('logs', 'readonly', (s) => s.getAll())) as PlayLog[] | undefined) ?? [];
}

/** 최근 keep개만 남기고 오래된 기록을 지운다 (config log.keep_sessions) */
export async function pruneLogs(keep: number): Promise<void> {
  const logs = await getLogs();
  if (logs.length <= keep) return;
  const old = [...logs]
    .sort((a, b) => (a.started_at < b.started_at ? -1 : 1))
    .slice(0, logs.length - keep);
  for (const l of old) await run('logs', 'readwrite', (s) => s.delete(l.session_id));
}

export async function clearLogs(): Promise<void> {
  await run('logs', 'readwrite', (s) => s.clear());
}

export async function getKv<T>(key: string): Promise<T | undefined> {
  return (await run('kv', 'readonly', (s) => s.get(key))) as T | undefined;
}

export async function setKv(key: string, value: unknown): Promise<void> {
  await run('kv', 'readwrite', (s) => s.put(value, key));
}

/** "지우지 말아 달라" 요청 (크롬이 공간이 모자랄 때 덜 지움 [추정]). 결과: 됨/안 됨/모름 */
export async function requestPersist(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null;
    if (await navigator.storage.persisted()) return true;
    return await navigator.storage.persist();
  } catch {
    return null;
  }
}

export async function persisted(): Promise<boolean | null> {
  try {
    return navigator.storage?.persisted ? await navigator.storage.persisted() : null;
  } catch {
    return null;
  }
}
