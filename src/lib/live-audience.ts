import { supabase } from "@/integrations/supabase/client";
import type { StreamPlatform } from "@/utils/onlineAttendance";

export interface LiveAudienceApiReport {
  ok: boolean;
  activeWatchers: number;
  linkWatchersByPlatform: Partial<Record<StreamPlatform, number>>;
  nativeMetrics: Array<{
    platform: string;
    native_live_viewers?: number | null;
    native_total_views?: number | null;
    source_mode?: string | null;
    external_stream_id?: string | null;
    last_synced_at?: string | null;
  }>;
  integrations: {
    youtubeApiConfigured: boolean;
    detectedYoutubeVideoId: string | null;
    facebookApiConfigured: boolean;
  };
  syncWarnings?: string[];
  syncedAt?: string;
  error?: string;
}

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token
    ? {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      }
    : { "Content-Type": "application/json" };
}

export async function sendStreamWatcherHeartbeat(params: {
  sessionId: string;
  platform: StreamPlatform;
  isActive?: boolean;
  referrer?: string;
}): Promise<{ ok: boolean; activeWatchers?: number }> {
  try {
    const res = await fetch("/api/live_audience", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "heartbeat",
        sessionId: params.sessionId,
        platform: params.platform,
        isActive: params.isActive !== false,
        referrer: params.referrer || "",
      }),
      keepalive: params.isActive === false,
    });
    const payload = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      activeWatchers?: number;
    };
    if (res.ok && payload.ok) {
      return { ok: true, activeWatchers: payload.activeWatchers };
    }
    return { ok: false };
  } catch {
    return { ok: false };
  }
}

export async function fetchLiveAudienceReport(
  syncExternalApis = true,
): Promise<LiveAudienceApiReport | null> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch(`/api/live_audience?sync=${syncExternalApis ? "1" : "0"}`, {
      method: "GET",
      headers,
    });
    if (!res.ok) return null;
    return (await res.json()) as LiveAudienceApiReport;
  } catch {
    return null;
  }
}

export async function updateNativePlatformViewerCount(params: {
  platform: StreamPlatform;
  liveViewers: number;
  totalViews?: number;
}): Promise<LiveAudienceApiReport> {
  try {
    const headers = await getAdminAuthHeaders();
    const res = await fetch("/api/live_audience", {
      method: "POST",
      headers,
      body: JSON.stringify({
        action: "set_native_count",
        platform: params.platform,
        liveViewers: params.liveViewers,
        totalViews: params.totalViews ?? 0,
      }),
    });
    const payload = (await res.json().catch(() => ({}))) as LiveAudienceApiReport;
    return {
      ...payload,
      ok: res.ok && Boolean(payload?.ok),
    };
  } catch (err) {
    return {
      ok: false,
      activeWatchers: 0,
      linkWatchersByPlatform: {},
      nativeMetrics: [],
      integrations: {
        youtubeApiConfigured: false,
        detectedYoutubeVideoId: null,
        facebookApiConfigured: false,
      },
      error: err instanceof Error ? err.message : "Failed to save viewer count.",
    };
  }
}
