import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  KSW_SYNC_CHANNEL,
  getQueuedSyncCount,
} from "@/utils/offlineSyncDb";
import { getQueryKeysForSyncedFormTypes } from "@/utils/realtimeSync";
import {
  triggerBackgroundSyncFlush,
  type SyncCompletionPayload,
} from "@/integrations/supabase/offlineSubmit";

export function useBackgroundSyncStatus() {
  const queryClient = useQueryClient();
  const [pendingCount, setPendingCount] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);
  const seenBatchIdsRef = useRef<Set<string>>(new Set());

  const refreshCount = useCallback(async () => {
    try {
      const count = await getQueuedSyncCount();
      setPendingCount(count);
    } catch {
      // Ignore IndexedDB unavailability
    }
  }, []);

  const handleSyncPayload = useCallback(
    (payload?: SyncCompletionPayload) => {
      if (!payload) return;
      if (typeof payload.remainingCount === "number") {
        setPendingCount(payload.remainingCount);
      } else {
        void refreshCount();
      }

      if (payload.type === "KSW_SYNC_COMPLETED" && (payload.syncedCount || 0) > 0) {
        if (payload.batchId) {
          if (seenBatchIdsRef.current.has(payload.batchId)) {
            return;
          }
          seenBatchIdsRef.current.add(payload.batchId);
        }

        const keys = getQueryKeysForSyncedFormTypes(payload.syncedFormTypes || []);
        for (const queryKey of keys) {
          void queryClient.invalidateQueries({ queryKey });
        }
        const summaryLabel =
          payload.syncedLabels && payload.syncedLabels.length > 0
            ? Array.from(new Set(payload.syncedLabels)).join(", ")
            : `${payload.syncedCount} submission(s)`;
        toast.success(`Synced to server: ${summaryLabel}`, {
          description: "Your offline submission has been sent to Supabase automatically.",
        });
      }
    },
    [queryClient, refreshCount],
  );

  const flushNow = useCallback(async () => {
    setIsSyncing(true);
    try {
      const summary = await triggerBackgroundSyncFlush();
      if (summary) {
        setPendingCount(summary.remainingCount);
        if (summary.syncedIds.length > 0) {
          const alreadyAnnounced = summary.batchId
            ? seenBatchIdsRef.current.has(summary.batchId)
            : false;
          if (summary.batchId) {
            seenBatchIdsRef.current.add(summary.batchId);
          }
          const keys = getQueryKeysForSyncedFormTypes(summary.syncedFormTypes);
          for (const queryKey of keys) {
            void queryClient.invalidateQueries({ queryKey });
          }
          if (!alreadyAnnounced) {
            toast.success(
              `Synced ${summary.syncedIds.length} queued submission${summary.syncedIds.length === 1 ? "" : "s"}!`,
            );
          }
        }
      } else {
        await refreshCount();
      }
    } finally {
      setIsSyncing(false);
    }
  }, [queryClient, refreshCount]);

  useEffect(() => {
    void refreshCount();

    const handleCustomEvent = (evt: Event) => {
      const custom = evt as CustomEvent<SyncCompletionPayload>;
      handleSyncPayload(custom.detail);
    };

    const handleOnline = () => {
      void flushNow();
    };

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as SyncCompletionPayload | undefined;
      if (data?.type === "KSW_SYNC_COMPLETED" || data?.type === "KSW_QUEUE_UPDATED") {
        handleSyncPayload(data);
      }
    };

    let broadcastChannel: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== "undefined") {
        broadcastChannel = new BroadcastChannel(KSW_SYNC_CHANNEL);
        broadcastChannel.onmessage = (event) => {
          handleSyncPayload(event.data as SyncCompletionPayload);
        };
      }
    } catch {
      // ignore
    }

    window.addEventListener("ksw-sync-updated", handleCustomEvent);
    window.addEventListener("online", handleOnline);
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.addEventListener("message", handleSwMessage);
    }

    // Attempt initial flush on load if online and queued items exist
    if (typeof navigator === "undefined" || navigator.onLine !== false) {
      void getQueuedSyncCount().then((count) => {
        if (count > 0) void flushNow();
      });
    }

    return () => {
      window.removeEventListener("ksw-sync-updated", handleCustomEvent);
      window.removeEventListener("online", handleOnline);
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.removeEventListener("message", handleSwMessage);
      }
      broadcastChannel?.close();
    };
  }, [flushNow, handleSyncPayload, refreshCount]);

  return {
    pendingCount,
    isSyncing,
    flushNow,
    refreshCount,
  };
}
