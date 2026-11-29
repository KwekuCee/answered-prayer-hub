import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { rawSupabase } from "@/integrations/supabase/client";
import {
  REALTIME_WATCHED_TABLES,
  getQueryKeysForTable,
} from "@/utils/realtimeSync";

/**
 * Keeps React Query caches across public pages and admin dashboards
 * immediately synchronized whenever Supabase rows are inserted, updated, or deleted.
 */
export function useRealtimeSync(): void {
  const queryClient = useQueryClient();
  const pendingTimersRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (typeof rawSupabase.channel !== "function") return;

    const pendingTimers = pendingTimersRef.current;

    const scheduleInvalidate = (queryKey: string[]) => {
      const signature = queryKey.join(":");
      if (pendingTimers.has(signature)) return;

      const timerId = window.setTimeout(() => {
        pendingTimers.delete(signature);
        void queryClient.invalidateQueries({ queryKey });
      }, 60);

      pendingTimers.set(signature, timerId);
    };

    const channel = rawSupabase.channel("ksw-global-realtime-sync");
    for (const table of REALTIME_WATCHED_TABLES) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          const keys = getQueryKeysForTable(table);
          for (const key of keys) {
            scheduleInvalidate(key);
          }
        },
      );
    }

    channel.subscribe();

    const handleVisibilityRefresh = () => {
      if (document.visibilityState === "visible") {
        void queryClient.invalidateQueries({
          predicate: (query) => query.getObserversCount() > 0,
        });
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityRefresh);

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityRefresh);
      for (const timerId of pendingTimers.values()) {
        window.clearTimeout(timerId);
      }
      pendingTimers.clear();
      if (typeof rawSupabase.removeChannel === "function") {
        void rawSupabase.removeChannel(channel);
      }
    };
  }, [queryClient]);
}
