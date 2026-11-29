import React from "react";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";
import { useBackgroundSyncStatus } from "@/hooks/useBackgroundSyncStatus";
import { RefreshCw, WifiOff, CloudUpload } from "lucide-react";

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  const { pendingCount, isSyncing, flushNow } = useBackgroundSyncStatus();

  if (isOnline && pendingCount === 0 && !isSyncing) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="offline-sync-indicator"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2.5 rounded-xl bg-zinc-900/95 border border-gold/40 backdrop-blur-md px-4 py-2.5 text-xs font-medium text-foreground shadow-2xl animate-fade-up max-w-[calc(100vw-2rem)]"
    >
      {!isOnline ? (
        <>
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-gold opacity-75" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-gold" />
          </span>
          <WifiOff className="w-4 h-4 text-gold shrink-0" />
          <span>
            Offline Mode
            {pendingCount > 0
              ? ` · ${pendingCount} queued to sync automatically when online`
              : " · Forms & cached resources remain available"}
          </span>
        </>
      ) : (
        <>
          <CloudUpload
            className={`w-4 h-4 text-gold shrink-0 ${isSyncing ? "animate-pulse" : ""}`}
          />
          <span>
            {isSyncing
              ? `Syncing ${pendingCount} queued submission${pendingCount === 1 ? "" : "s"}...`
              : `${pendingCount} queued submission${pendingCount === 1 ? "" : "s"} ready to sync`}
          </span>
          <button
            type="button"
            disabled={isSyncing}
            onClick={() => void flushNow()}
            data-testid="sync-now-btn"
            className="ml-1 inline-flex items-center gap-1 rounded-lg bg-gradient-gold text-navy font-bold px-2.5 py-1 text-[11px] shadow-sm hover:opacity-90 disabled:opacity-60"
          >
            <RefreshCw className={`w-3 h-3 ${isSyncing ? "animate-spin" : ""}`} />
            {isSyncing ? "Syncing" : "Sync Now"}
          </button>
        </>
      )}
    </div>
  );
};

export default OfflineIndicator;
