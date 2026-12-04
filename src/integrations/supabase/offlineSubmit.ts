import {
  rawSupabase,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
} from "@/integrations/supabase/client";
import {
  KSW_SYNC_CHANNEL,
  KSW_SYNC_TAG,
  enqueueSyncSubmission,
  getQueuedSyncCount,
  replayQueuedSubmissions,
  type SyncReplaySummary,
} from "@/utils/offlineSyncDb";
import {
  createQueuedSubmission,
  isNetworkFailureError,
  type SyncFormType,
  type SyncOperation,
} from "@/utils/offlineSyncQueue";

export interface SyncCompletionPayload {
  type: "KSW_SYNC_COMPLETED" | "KSW_QUEUE_UPDATED";
  batchId?: string;
  syncedCount?: number;
  syncedFormTypes?: string[];
  syncedLabels?: string[];
  droppedCount?: number;
  remainingCount?: number;
}

export function notifySyncQueueUpdated(remainingCount?: number): void {
  const payload: SyncCompletionPayload = {
    type: "KSW_QUEUE_UPDATED",
    remainingCount,
  };
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("ksw-sync-updated", { detail: payload }));
  }
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(KSW_SYNC_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignore
  }
}

export async function registerBackgroundSyncTag(): Promise<boolean> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }
  try {
    const registration = (await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ])) as (ServiceWorkerRegistration & {
      sync?: { register: (tag: string) => Promise<void> };
    }) | null;

    if (registration?.sync && typeof registration.sync.register === "function") {
      await registration.sync.register(KSW_SYNC_TAG);
      return true;
    }
  } catch {
    // Fallback to online event / manual flush
  }
  return false;
}

export async function triggerBackgroundSyncFlush(): Promise<SyncReplaySummary | null> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return null;
  }

  // Ask active Service Worker if available AND run direct replay fallback with navigator.locks guard
  try {
    if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg?.active) {
        reg.active.postMessage({ type: "KSW_TRIGGER_SYNC" });
      }
    }
  } catch {
    // ignore
  }

  const summary = await replayQueuedSubmissions(fetch);
  if (summary.syncedIds.length > 0 || summary.droppedIds.length > 0) {
    const payload: SyncCompletionPayload = {
      type: "KSW_SYNC_COMPLETED",
      batchId: summary.batchId,
      syncedCount: summary.syncedIds.length,
      syncedFormTypes: summary.syncedFormTypes,
      syncedLabels: summary.syncedLabels,
      droppedCount: summary.droppedIds.length,
      remainingCount: summary.remainingCount,
    };
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("ksw-sync-updated", { detail: payload }));
    }
  } else {
    notifySyncQueueUpdated(summary.remainingCount);
  }
  return summary;
}

export interface SubmitWithBackgroundSyncOptions<T = unknown> {
  formType: SyncFormType;
  label: string;
  operation: SyncOperation;
  target: string;
  payload: Record<string, unknown>;
  onConflict?: string;
  matchColumn?: string;
  matchValue?: string;
  selectReturned?: boolean;
  timeoutMs?: number;
  skipQueueWhenOnlineRejects?: boolean;
  executeOnline?: () => Promise<{ data?: T; error: unknown }>;
}

export type SubmitWithBackgroundSyncResult<T = unknown> =
  | { status: "synced"; data?: T }
  | { status: "queued"; queueId: string; remainingCount: number };

async function withNetworkTimeout<T>(promise: PromiseLike<T>, ms = 12_000): Promise<T> {
  return Promise.race([
    Promise.resolve(promise),
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error("Request timeout")), ms),
    ),
  ]);
}

async function queueForServiceWorkerSync(
  options: SubmitWithBackgroundSyncOptions,
): Promise<{ queueId: string; remainingCount: number }> {
  const item = createQueuedSubmission({
    formType: options.formType,
    label: options.label,
    operation: options.operation,
    target: options.target,
    payload: options.payload,
    onConflict: options.onConflict,
    matchColumn: options.matchColumn,
    matchValue: options.matchValue,
    supabaseUrl: SUPABASE_URL,
    supabaseAnonKey: SUPABASE_PUBLISHABLE_KEY,
  });

  await enqueueSyncSubmission(item);
  await registerBackgroundSyncTag();
  const remainingCount = await getQueuedSyncCount();
  notifySyncQueueUpdated(remainingCount);
  return { queueId: item.id, remainingCount };
}

export async function submitWithBackgroundSync<T = unknown>(
  options: SubmitWithBackgroundSyncOptions<T>,
): Promise<SubmitWithBackgroundSyncResult<T>> {
  const isOffline =
    typeof navigator !== "undefined" && navigator.onLine === false;

  if (isOffline) {
    const queued = await queueForServiceWorkerSync(options);
    return { status: "queued", ...queued };
  }

  try {
    let result: { data?: unknown; error: unknown };
    if (options.executeOnline) {
      result = await withNetworkTimeout(
        options.executeOnline(),
        options.timeoutMs ?? 12_000,
      );
    } else if (options.operation === "rpc") {
      result = await withNetworkTimeout(
        (rawSupabase as any).rpc(options.target, options.payload),
        options.timeoutMs ?? 12_000,
      );
    } else if (options.operation === "upsert") {
      const builder = rawSupabase
        .from(options.target as any)
        .upsert(
          options.payload as any,
          options.onConflict ? { onConflict: options.onConflict } : undefined,
        );
      result = await withNetworkTimeout(
        options.selectReturned ? builder.select() : builder,
        options.timeoutMs ?? 12_000,
      );
    } else if (options.operation === "update") {
      const builder = rawSupabase
        .from(options.target as any)
        .update(options.payload as any)
        .eq(options.matchColumn || "id", options.matchValue || "");
      result = await withNetworkTimeout(
        options.selectReturned ? builder.select() : builder,
        options.timeoutMs ?? 12_000,
      );
    } else {
      const builder = rawSupabase
        .from(options.target as any)
        .insert(options.payload as any);
      result = await withNetworkTimeout(
        options.selectReturned ? builder.select() : builder,
        options.timeoutMs ?? 12_000,
      );
    }

    if (result.error) {
      if (
        !options.skipQueueWhenOnlineRejects &&
        isNetworkFailureError(result.error)
      ) {
        const queued = await queueForServiceWorkerSync(options);
        return { status: "queued", ...queued };
      }
      throw result.error;
    }

    return { status: "synced", data: result.data as T };
  } catch (err) {
    if (isNetworkFailureError(err)) {
      const queued = await queueForServiceWorkerSync(options);
      return { status: "queued", ...queued };
    }
    throw err;
  }
}
