export const PRIMARY_STORAGE_KEY = 'fait2spee_workout_db_v2';
export const LEGACY_STORAGE_KEYS = ['fait2spee_workout_db_v1', 'fait2spee_db_v1'] as const;
export const BACKUP_SNAPSHOT_KEY = 'fait2spee_workout_db_snapshot_v1';
export const QUARANTINE_STORAGE_KEY = 'fait2spee_workout_db_quarantine_v1';

const IDB_NAME = 'fait2spee_idb_v1';
const IDB_VERSION = 1;
const IDB_STORE_NAME = 'db_records';

export type IdbRecordKey =
  | 'primary'
  | 'last_known_good'
  | 'pre_migration'
  | 'pre_import'
  | 'quarantine';

export type BackupSnapshotKind = 'last_known_good' | 'pre_migration' | 'pre_import';

export interface BackupSnapshotRecord {
  kind: BackupSnapshotKind;
  version: number;
  savedAt: string;
  json: string;
}

export interface QuarantineRecord {
  source: 'localStorage' | 'indexedDB';
  reason: string;
  quarantinedAt: string;
  rawText: string;
}

export interface StorageStatusNotice {
  level: 'info' | 'warning' | 'error';
  code:
    | 'ok'
    | 'quarantined'
    | 'recovered_from_snapshot'
    | 'recovered_from_idb'
    | 'partial_recovery'
    | 'mirror_quota_exceeded'
    | 'write_failed';
  message: string;
  timestamp: string;
}

export interface StorageMirrorWriteResult {
  ok: boolean;
  quotaExceeded: boolean;
  error?: string;
}

export interface StorageWriteResult {
  ok: boolean;
  localStorageOk: boolean;
  indexedDbPending: boolean;
  quotaExceeded: boolean;
  error?: string;
}

let currentStorageStatus: StorageStatusNotice | null = null;
const statusListeners = new Set<(notice: StorageStatusNotice | null) => void>();

export function getCurrentStorageStatus(): StorageStatusNotice | null {
  return currentStorageStatus;
}

export function publishStorageStatus(notice: StorageStatusNotice | null): void {
  currentStorageStatus = notice;
  for (const listener of statusListeners) {
    try {
      listener(notice);
    } catch {
      // Ignore subscriber UI errors
    }
  }
}

export function subscribeStorageStatus(
  listener: (notice: StorageStatusNotice | null) => void,
): () => void {
  statusListeners.add(listener);
  return () => {
    statusListeners.delete(listener);
  };
}

export function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name?: unknown }).name) : '';
  const code = 'code' in err ? Number((err as { code?: unknown }).code) : 0;
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    code === 22 ||
    code === 1014
  );
}

export function hasLocalStorage(): boolean {
  try {
    return typeof localStorage !== 'undefined';
  } catch {
    return false;
  }
}

export function readLocalStorageRaw(key: string): string | null {
  if (!hasLocalStorage()) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeLocalStorageRaw(key: string, value: string): StorageMirrorWriteResult {
  if (!hasLocalStorage()) {
    return {
      ok: false,
      quotaExceeded: false,
      error: 'localStorage indisponible dans cet environnement.',
    };
  }
  try {
    localStorage.setItem(key, value);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    return {
      ok: false,
      quotaExceeded: isQuotaError(err),
      error: err instanceof Error ? err.message : 'Erreur inconnue d’écriture localStorage.',
    };
  }
}

export function removeLocalStorageKey(key: string): void {
  if (!hasLocalStorage()) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function hasIndexedDb(): boolean {
  try {
    return typeof indexedDB !== 'undefined';
  } catch {
    return false;
  }
}

function openPrimaryIdb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE_NAME)) {
          db.createObjectStore(IDB_STORE_NAME);
        }
      };
      request.onsuccess = () => {
        resolve(request.result);
      };
      request.onerror = () => {
        resolve(null);
      };
      request.onblocked = () => {
        resolve(null);
      };
    } catch {
      resolve(null);
    }
  });
}

export async function readIdbRecord<T>(key: IdbRecordKey): Promise<T | null> {
  const db = await openPrimaryIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readonly');
      const store = tx.objectStore(IDB_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => {
        resolve((req.result as T | undefined) ?? null);
      };
      req.onerror = () => {
        resolve(null);
      };
      tx.oncomplete = () => {
        db.close();
      };
      tx.onabort = () => {
        db.close();
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function writeIdbRecord<T>(
  key: IdbRecordKey,
  value: T,
): Promise<{ ok: boolean; error?: string }> {
  const db = await openPrimaryIdb();
  if (!db) {
    return { ok: false, error: 'IndexedDB indisponible.' };
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.put(value, key);
      tx.oncomplete = () => {
        db.close();
        finish({ ok: true });
      };
      tx.onerror = () => {
        const errMsg = tx.error?.message ?? 'Erreur d’écriture IndexedDB.';
        db.close();
        finish({ ok: false, error: errMsg });
      };
      tx.onabort = () => {
        const errMsg = tx.error?.message ?? 'Transaction IndexedDB annulée.';
        db.close();
        finish({ ok: false, error: errMsg });
      };
    } catch (err) {
      db.close();
      finish({
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur d’accès IndexedDB.',
      });
    }
  });
}

export async function deleteIdbRecord(key: IdbRecordKey): Promise<boolean> {
  const db = await openPrimaryIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE_NAME, 'readwrite');
      const store = tx.objectStore(IDB_STORE_NAME);
      store.delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export function saveQuarantineRecordSync(
  rawText: string,
  reason: string,
  source: 'localStorage' | 'indexedDB',
): QuarantineRecord {
  const record: QuarantineRecord = {
    source,
    reason,
    quarantinedAt: new Date().toISOString(),
    rawText,
  };
  writeLocalStorageRaw(QUARANTINE_STORAGE_KEY, JSON.stringify(record));
  void writeIdbRecord('quarantine', record);
  return record;
}

export function getQuarantineRecordSync(): QuarantineRecord | null {
  const raw = readLocalStorageRaw(QUARANTINE_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<QuarantineRecord>;
    if (
      parsed &&
      typeof parsed.rawText === 'string' &&
      typeof parsed.reason === 'string' &&
      typeof parsed.quarantinedAt === 'string'
    ) {
      return {
        source: parsed.source === 'indexedDB' ? 'indexedDB' : 'localStorage',
        reason: parsed.reason,
        quarantinedAt: parsed.quarantinedAt,
        rawText: parsed.rawText,
      };
    }
  } catch {
    // Ignore invalid quarantine wrapper
  }
  return null;
}

export async function getQuarantineRecordAsync(): Promise<QuarantineRecord | null> {
  const fromIdb = await readIdbRecord<QuarantineRecord>('quarantine');
  if (fromIdb && typeof fromIdb.rawText === 'string') return fromIdb;
  return getQuarantineRecordSync();
}

export async function clearQuarantineRecords(): Promise<void> {
  removeLocalStorageKey(QUARANTINE_STORAGE_KEY);
  await deleteIdbRecord('quarantine');
}

export function saveBackupSnapshotSync(
  kind: BackupSnapshotKind,
  version: number,
  json: string,
): BackupSnapshotRecord {
  const record: BackupSnapshotRecord = {
    kind,
    version,
    savedAt: new Date().toISOString(),
    json,
  };
  // Always keep latest snapshot in localStorage if space permits, and persist by kind in IndexedDB
  writeLocalStorageRaw(BACKUP_SNAPSHOT_KEY, JSON.stringify(record));
  void writeIdbRecord(kind, record);
  return record;
}

export function getBackupSnapshotSync(): BackupSnapshotRecord | null {
  const raw = readLocalStorageRaw(BACKUP_SNAPSHOT_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BackupSnapshotRecord>;
    if (parsed && typeof parsed.json === 'string' && typeof parsed.savedAt === 'string') {
      const kind: BackupSnapshotKind =
        parsed.kind === 'pre_import' || parsed.kind === 'pre_migration'
          ? parsed.kind
          : 'last_known_good';
      return {
        kind,
        version: typeof parsed.version === 'number' ? parsed.version : 4,
        savedAt: parsed.savedAt,
        json: parsed.json,
      };
    }
  } catch {
    // Ignore malformed snapshot wrapper
  }
  return null;
}

export async function getBackupSnapshotAsync(
  preferredKind?: BackupSnapshotKind,
): Promise<BackupSnapshotRecord | null> {
  if (preferredKind) {
    const exact = await readIdbRecord<BackupSnapshotRecord>(preferredKind);
    if (exact && typeof exact.json === 'string') return exact;
  }
  const order: BackupSnapshotKind[] = ['pre_import', 'pre_migration', 'last_known_good'];
  for (const kind of order) {
    const found = await readIdbRecord<BackupSnapshotRecord>(kind);
    if (found && typeof found.json === 'string') return found;
  }
  return getBackupSnapshotSync();
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.storage &&
      typeof navigator.storage.persist === 'function'
    ) {
      const already =
        typeof navigator.storage.persisted === 'function'
          ? await navigator.storage.persisted()
          : false;
      if (already) return true;
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore unsupported environments
  }
  return false;
}
