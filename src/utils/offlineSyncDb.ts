import {
  buildFallbackSingleMemberPayloads,
  buildInviterEmailWakeupSpec,
  buildSupabaseRequestSpec,
  classifySyncHttpStatus,
  createSyncBatchId,
  extractInsertedMemberIdsFromRpcResponse,
  isMissingBatchRpcHttpFailure,
  type QueuedSubmission,
} from "./offlineSyncQueue";

const DB_NAME = "ksw-background-sync-db";
const DB_VERSION = 1;
const STORE_NAME = "queued-submissions";
export const KSW_SYNC_TAG = "ksw-form-sync";
export const KSW_SYNC_CHANNEL = "ksw-sync-events";

export interface SyncReplaySummary {
  batchId: string;
  syncedIds: string[];
  syncedFormTypes: string[];
  syncedLabels: string[];
  droppedIds: string[];
  remainingCount: number;
}

function getIndexedDB(): IDBFactory | null {
  if (typeof globalThis !== "undefined" && "indexedDB" in globalThis && globalThis.indexedDB) {
    return globalThis.indexedDB;
  }
  return null;
}

function openSyncDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const idb = getIndexedDB();
    if (!idb) {
      reject(new Error("IndexedDB is unavailable in this environment."));
      return;
    }

    const request = idb.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open IndexedDB"));
  });
}

export async function enqueueSyncSubmission(item: QueuedSubmission): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

export async function getQueuedSyncSubmissions(): Promise<QueuedSubmission[]> {
  const idb = getIndexedDB();
  if (!idb) return [];
  const db = await openSyncDb();
  try {
    return await new Promise<QueuedSubmission[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).getAll();
      request.onsuccess = () => {
        const rows = (request.result as QueuedSubmission[]) || [];
        rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
        resolve(rows);
      };
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function getQueuedSyncCount(): Promise<number> {
  const idb = getIndexedDB();
  if (!idb) return 0;
  const db = await openSyncDb();
  try {
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const request = tx.objectStore(STORE_NAME).count();
      request.onsuccess = () => resolve(Number(request.result) || 0);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

export async function removeQueuedSyncSubmission(id: string): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function updateQueuedSyncSubmission(item: QueuedSubmission): Promise<void> {
  const db = await openSyncDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function runWithLock<T>(fn: () => Promise<T>): Promise<T> {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const locks = (nav as (Navigator & { locks?: { request: (name: string, cb: () => Promise<T>) => Promise<T> } }) | undefined)?.locks;
  if (locks && typeof locks.request === "function") {
    return locks.request("ksw-background-sync-replay", fn);
  }
  return fn();
}

async function wakeInviterEmailForSyncedMembers(
  fetchImpl: typeof fetch,
  item: QueuedSubmission,
  target: string,
  responseData: unknown,
): Promise<void> {
  const memberIds = extractInsertedMemberIdsFromRpcResponse(target, responseData);
  const spec = buildInviterEmailWakeupSpec(
    item.supabaseUrl,
    item.supabaseAnonKey,
    memberIds,
  );
  if (!spec) return;

  await fetchImpl(spec.url, {
    method: spec.method,
    headers: spec.headers,
    body: spec.body,
  }).catch(() => {});
}

async function replayBatchFallback(
  fetchImpl: typeof fetch,
  item: QueuedSubmission,
): Promise<{ status: number; memberIds: string[]; errorText?: string }> {
  const singlePayloads = buildFallbackSingleMemberPayloads(item.payload);
  if (singlePayloads.length === 0) {
    return { status: 400, memberIds: [], errorText: "No valid contacts in queued batch." };
  }

  const memberIds: string[] = [];
  for (const singlePayload of singlePayloads) {
    const singleSpec = buildSupabaseRequestSpec({
      ...item,
      operation: "rpc",
      target: "register_member",
      payload: singlePayload,
    });
    const res = await fetchImpl(singleSpec.url, {
      method: singleSpec.method,
      headers: singleSpec.headers,
      body: singleSpec.body,
    });
    if (!res.ok) {
      const errorText = await res.text().catch(() => `HTTP ${res.status}`);
      return { status: res.status, memberIds, errorText };
    }
    const parsed = await res.clone().json().catch(() => null);
    if (typeof parsed === "string" && parsed.trim()) {
      memberIds.push(parsed.trim());
    }
  }
  return { status: 200, memberIds };
}

export async function replayQueuedSubmissions(
  fetchImpl: typeof fetch = fetch,
): Promise<SyncReplaySummary> {
  return runWithLock(async () => {
    const batchId = createSyncBatchId();
    const items = await getQueuedSyncSubmissions();
    const syncedIds: string[] = [];
    const syncedFormTypes: string[] = [];
    const syncedLabels: string[] = [];
    const droppedIds: string[] = [];

    for (const item of items) {
      try {
        const spec = buildSupabaseRequestSpec(item);
        const response = await fetchImpl(spec.url, {
          method: spec.method,
          headers: spec.headers,
          body: spec.body,
        });

        let decision = classifySyncHttpStatus(response.status, item.attempts);
        let parsedJson: unknown = null;
        let errText = `HTTP ${response.status}`;

        if (decision === "success") {
          if (
            item.operation === "rpc" &&
            (item.target === "register_member" || item.target === "register_members_batch")
          ) {
            parsedJson = await response.clone().json().catch(() => null);
          }
        } else {
          errText = await response.text().catch(() => `HTTP ${response.status}`);
          if (
            item.operation === "rpc" &&
            item.target === "register_members_batch" &&
            isMissingBatchRpcHttpFailure(response.status, errText)
          ) {
            const fallback = await replayBatchFallback(fetchImpl, item);
            decision = classifySyncHttpStatus(fallback.status, item.attempts);
            if (decision === "success") {
              parsedJson = { memberIds: fallback.memberIds };
            } else if (fallback.errorText) {
              errText = fallback.errorText;
            }
          }
        }

        if (decision === "success") {
          await removeQueuedSyncSubmission(item.id);
          syncedIds.push(item.id);
          syncedFormTypes.push(item.formType);
          syncedLabels.push(item.label);

          if (
            item.operation === "rpc" &&
            (item.target === "register_member" || item.target === "register_members_batch")
          ) {
            void wakeInviterEmailForSyncedMembers(
              fetchImpl,
              item,
              item.target,
              parsedJson,
            );
          }
        } else if (decision === "drop_permanent") {
          await removeQueuedSyncSubmission(item.id);
          droppedIds.push(item.id);
        } else {
          await updateQueuedSyncSubmission({
            ...item,
            attempts: item.attempts + 1,
            lastError: errText.slice(0, 240),
          });
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Network unavailable";
        await updateQueuedSyncSubmission({
          ...item,
          attempts: item.attempts + 1,
          lastError: msg.slice(0, 240),
        });
      }
    }

    const remainingCount = await getQueuedSyncCount();
    return {
      batchId,
      syncedIds,
      syncedFormTypes,
      syncedLabels,
      droppedIds,
      remainingCount,
    };
  });
}
