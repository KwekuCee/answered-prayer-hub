import {
  authorizeSmsAdminRequest,
  cleanEnvValue,
  fetchSupabaseJson,
  postSupabaseJson,
  readJsonBody,
  resolveSupabaseServerEnv,
  sendJson,
  type VercelRequest,
  type VercelResponse,
} from "./_shared.js";

const VALID_PLATFORMS = [
  "Website",
  "YouTube",
  "Instagram",
  "TikTok",
  "Telegram",
  "Facebook",
  "Other",
] as const;

type StreamPlatform = (typeof VALID_PLATFORMS)[number];

function normalizePlatform(raw: unknown): StreamPlatform {
  const clean = String(raw ?? "").trim().toLowerCase();
  if (!clean) return "Website";
  if (clean === "yt" || clean.includes("youtube")) return "YouTube";
  if (clean === "ig" || clean.includes("insta")) return "Instagram";
  if (clean === "tt" || clean.includes("tiktok")) return "TikTok";
  if (clean === "tg" || clean.includes("telegram")) return "Telegram";
  if (clean === "fb" || clean.includes("facebook")) return "Facebook";
  if (clean === "web" || clean === "site" || clean === "website" || clean === "direct") {
    return "Website";
  }
  return "Other";
}

function extractYouTubeVideoId(rawUrl: string): string | null {
  const input = String(rawUrl ?? "").trim();
  if (!input) return null;
  try {
    const parsed = new URL(input);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    if (host === "youtu.be") {
      const seg = parsed.pathname.split("/").filter(Boolean)[0] || "";
      return /^[A-Za-z0-9_-]{6,}$/.test(seg) ? seg : null;
    }
    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const v = parsed.searchParams.get("v");
      if (v && /^[A-Za-z0-9_-]{6,}$/.test(v)) return v;
      const segs = parsed.pathname.split("/").filter(Boolean);
      if (segs.length >= 2 && ["embed", "live", "shorts", "v"].includes(segs[0])) {
        return /^[A-Za-z0-9_-]{6,}$/.test(segs[1]) ? segs[1] : null;
      }
    }
  } catch {
    const match = input.match(/(?:v=|youtu\.be\/|youtube\.com\/(?:embed|live|shorts)\/)([A-Za-z0-9_-]{6,})/);
    if (match?.[1]) return match[1];
  }
  return null;
}

async function fetchYouTubeLiveStats(params: {
  videoId: string;
  apiKey: string;
}): Promise<{ ok: boolean; liveViewers: number; totalViews: number; error?: string }> {
  const { videoId, apiKey } = params;
  try {
    const endpoint = `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails,statistics&id=${encodeURIComponent(videoId)}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      return { ok: false, liveViewers: 0, totalViews: 0, error: `YouTube API HTTP ${res.status}` };
    }
    const payload = (await res.json()) as {
      items?: Array<{
        liveStreamingDetails?: { concurrentViewers?: string };
        statistics?: { viewCount?: string };
      }>;
    };
    const item = payload?.items?.[0];
    if (!item) {
      return { ok: false, liveViewers: 0, totalViews: 0, error: "YouTube stream video not found." };
    }
    const liveViewers = Math.max(0, Number.parseInt(item.liveStreamingDetails?.concurrentViewers || "0", 10) || 0);
    const totalViews = Math.max(0, Number.parseInt(item.statistics?.viewCount || "0", 10) || 0);
    return { ok: true, liveViewers, totalViews };
  } catch (err) {
    return {
      ok: false,
      liveViewers: 0,
      totalViews: 0,
      error: err instanceof Error ? err.message : "Failed to reach YouTube Data API.",
    };
  }
}

async function fetchFacebookLiveStats(params: {
  videoId: string;
  accessToken: string;
}): Promise<{ ok: boolean; liveViewers: number; error?: string }> {
  const { videoId, accessToken } = params;
  try {
    const endpoint = `https://graph.facebook.com/v21.0/${encodeURIComponent(videoId)}?fields=live_views,status&access_token=${encodeURIComponent(accessToken)}`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) {
      return { ok: false, liveViewers: 0, error: `Facebook Graph API HTTP ${res.status}` };
    }
    const payload = (await res.json()) as { live_views?: number };
    const liveViewers = Math.max(0, Number(payload?.live_views ?? 0) || 0);
    return { ok: true, liveViewers };
  } catch (err) {
    return {
      ok: false,
      liveViewers: 0,
      error: err instanceof Error ? err.message : "Failed to reach Facebook Graph API.",
    };
  }
}

async function countActiveLinkWatchers(supabaseUrl: string, apiKey: string): Promise<{
  total: number;
  byPlatform: Record<StreamPlatform, number>;
}> {
  const byPlatform = Object.fromEntries(VALID_PLATFORMS.map((p) => [p, 0])) as Record<
    StreamPlatform,
    number
  >;
  const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();

  let res = await fetchSupabaseJson<Array<{ platform?: string | null }>>(
    supabaseUrl,
    apiKey,
    `live_stream_watchers?is_active=eq.true&last_seen=gte.${encodeURIComponent(fiveMinAgo)}&select=platform`,
  );

  if (!res.ok) {
    // Graceful fallback if platform column migration is pending
    res = await fetchSupabaseJson<Array<{ session_id?: string }>>(
      supabaseUrl,
      apiKey,
      `live_stream_watchers?is_active=eq.true&last_seen=gte.${encodeURIComponent(fiveMinAgo)}&select=session_id`,
    );
  }

  const rows = res.data || [];
  for (const row of rows) {
    const plat = normalizePlatform((row as { platform?: string }).platform);
    byPlatform[plat] = (byPlatform[plat] || 0) + 1;
  }
  return { total: rows.length, byPlatform };
}

async function buildAdminAudienceReport(params: {
  supabaseUrl: string;
  dbKey: string;
  userId?: string;
  syncExternalApis?: boolean;
}) {
  const { supabaseUrl, dbKey, userId, syncExternalApis = true } = params;
  const youtubeApiKey = cleanEnvValue(process.env.YOUTUBE_API_KEY);
  const envYtVideoId = cleanEnvValue(process.env.YOUTUBE_LIVE_VIDEO_ID);
  const facebookToken = cleanEnvValue(process.env.FACEBOOK_ACCESS_TOKEN);
  const facebookVideoId = cleanEnvValue(process.env.FACEBOOK_LIVE_VIDEO_ID);

  const settingsRes = await fetchSupabaseJson<
    Array<{ stream_url?: string | null; url?: string | null; is_active?: boolean | null }>
  >(supabaseUrl, dbKey, "live_stream_settings?select=*&order=updated_at.desc&limit=1");
  const latestStream = settingsRes.data?.[0];
  const activeUrl = String(latestStream?.stream_url || latestStream?.url || "").trim();
  const detectedYoutubeVideoId = envYtVideoId || extractYouTubeVideoId(activeUrl);

  const syncWarnings: string[] = [];

  if (syncExternalApis && youtubeApiKey && detectedYoutubeVideoId) {
    const ytStats = await fetchYouTubeLiveStats({
      videoId: detectedYoutubeVideoId,
      apiKey: youtubeApiKey,
    });
    if (ytStats.ok) {
      await postSupabaseJson(
        supabaseUrl,
        dbKey,
        "live_platform_metrics?on_conflict=platform",
        {
          platform: "YouTube",
          native_live_viewers: ytStats.liveViewers,
          native_total_views: ytStats.totalViews,
          source_mode: "auto_api",
          external_stream_id: detectedYoutubeVideoId,
          last_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...(userId ? { updated_by: userId } : {}),
        },
        "resolution=merge-duplicates,return=minimal",
      );
    } else if (ytStats.error) {
      syncWarnings.push(`YouTube: ${ytStats.error}`);
    }
  }

  if (syncExternalApis && facebookToken && facebookVideoId) {
    const fbStats = await fetchFacebookLiveStats({
      videoId: facebookVideoId,
      accessToken: facebookToken,
    });
    if (fbStats.ok) {
      await postSupabaseJson(
        supabaseUrl,
        dbKey,
        "live_platform_metrics?on_conflict=platform",
        {
          platform: "Facebook",
          native_live_viewers: fbStats.liveViewers,
          source_mode: "auto_api",
          external_stream_id: facebookVideoId,
          last_synced_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          ...(userId ? { updated_by: userId } : {}),
        },
        "resolution=merge-duplicates,return=minimal",
      );
    } else if (fbStats.error) {
      syncWarnings.push(`Facebook: ${fbStats.error}`);
    }
  }

  const [watchers, metricsRes] = await Promise.all([
    countActiveLinkWatchers(supabaseUrl, dbKey),
    fetchSupabaseJson<
      Array<{
        platform: string;
        native_live_viewers?: number | null;
        native_total_views?: number | null;
        source_mode?: string | null;
        external_stream_id?: string | null;
        last_synced_at?: string | null;
      }>
    >(supabaseUrl, dbKey, "live_platform_metrics?select=*"),
  ]);

  return {
    ok: true,
    activeWatchers: watchers.total,
    linkWatchersByPlatform: watchers.byPlatform,
    nativeMetrics: metricsRes.data || [],
    integrations: {
      youtubeApiConfigured: Boolean(youtubeApiKey),
      detectedYoutubeVideoId: detectedYoutubeVideoId || null,
      facebookApiConfigured: Boolean(facebookToken && facebookVideoId),
    },
    syncWarnings,
    syncedAt: new Date().toISOString(),
  };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return;
  }

  const { supabaseUrl, serviceRoleKey, anonKey } = resolveSupabaseServerEnv();
  const dbKey = serviceRoleKey || anonKey;

  if (!supabaseUrl || !dbKey) {
    sendJson(res, 503, { ok: false, error: "Supabase environment is not configured." });
    return;
  }

  if (req.method === "GET") {
    const requestUrl = new URL(req.url || "/", "http://localhost");
    const mode = requestUrl.searchParams.get("mode");
    if (mode === "count") {
      const watchers = await countActiveLinkWatchers(supabaseUrl, dbKey);
      sendJson(res, 200, { ok: true, activeWatchers: watchers.total });
      return;
    }

    const auth = await authorizeSmsAdminRequest({ req, supabaseUrl, serviceRoleKey, anonKey });
    if (!auth.authorized || auth.role !== "super_admin") {
      sendJson(res, !auth.authorized ? auth.status : 403, {
        ok: false,
        error: !auth.authorized ? auth.error : "Super Admin access required.",
      });
      return;
    }

    const report = await buildAdminAudienceReport({
      supabaseUrl,
      dbKey: serviceRoleKey || auth.bearerToken,
      userId: auth.userId,
      syncExternalApis: requestUrl.searchParams.get("sync") !== "0",
    });
    sendJson(res, 200, report);
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { ok: false, error: "Method Not Allowed" });
    return;
  }

  const body = await readJsonBody<{
    action?: string;
    sessionId?: string;
    platform?: string;
    isActive?: boolean;
    referrer?: string;
    liveViewers?: number;
    totalViews?: number;
  }>(req);

  const action = String(body.action ?? "heartbeat").trim();

  if (action === "heartbeat") {
    const sessionId = String(body.sessionId ?? "").trim().slice(0, 120);
    if (sessionId.length < 8) {
      sendJson(res, 400, { ok: false, error: "Valid sessionId is required." });
      return;
    }

    const platform = normalizePlatform(body.platform);
    const isActive = body.isActive !== false;
    const referrer = String(body.referrer ?? "").trim().slice(0, 300);

    // Try hardened SECURITY DEFINER RPC first, then direct service_role upsert fallback
    const rpcRes = await postSupabaseJson<number>(
      supabaseUrl,
      dbKey,
      "rpc/record_stream_link_visit",
      {
        p_session_id: sessionId,
        p_platform: platform,
        p_is_active: isActive,
        p_referrer: referrer,
      },
      "return=representation",
    );

    if (rpcRes.ok && typeof rpcRes.data === "number") {
      sendJson(res, 200, { ok: true, activeWatchers: rpcRes.data, platform });
      return;
    }

    if (serviceRoleKey) {
      const upsertRes = await postSupabaseJson(
        supabaseUrl,
        serviceRoleKey,
        "live_stream_watchers?on_conflict=session_id",
        {
          session_id: sessionId,
          platform,
          is_active: isActive,
          last_seen: new Date().toISOString(),
          referrer,
        },
        "resolution=merge-duplicates,return=minimal",
      );
      if (!upsertRes.ok) {
        await postSupabaseJson(
          supabaseUrl,
          serviceRoleKey,
          "live_stream_watchers?on_conflict=session_id",
          {
            session_id: sessionId,
            is_active: isActive,
            last_seen: new Date().toISOString(),
          },
          "resolution=merge-duplicates,return=minimal",
        );
      }
    }

    const watchers = await countActiveLinkWatchers(supabaseUrl, dbKey);
    sendJson(res, 200, { ok: true, activeWatchers: watchers.total, platform });
    return;
  }

  // Admin-authenticated actions below
  const auth = await authorizeSmsAdminRequest({ req, supabaseUrl, serviceRoleKey, anonKey });
  if (!auth.authorized || auth.role !== "super_admin") {
    sendJson(res, !auth.authorized ? auth.status : 403, {
      ok: false,
      error: !auth.authorized ? auth.error : "Super Admin access required.",
    });
    return;
  }

  const adminDbKey = serviceRoleKey || auth.bearerToken;

  if (action === "sync_platforms") {
    const report = await buildAdminAudienceReport({
      supabaseUrl,
      dbKey: adminDbKey,
      userId: auth.userId,
      syncExternalApis: true,
    });
    sendJson(res, 200, report);
    return;
  }

  if (action === "set_native_count") {
    const platform = normalizePlatform(body.platform);
    const liveViewers = Math.max(0, Math.round(Number(body.liveViewers ?? 0) || 0));
    const totalViews = Math.max(0, Math.round(Number(body.totalViews ?? 0) || 0));

    const saveRes = await postSupabaseJson<unknown[]>(
      supabaseUrl,
      adminDbKey,
      "live_platform_metrics?on_conflict=platform",
      {
        platform,
        native_live_viewers: liveViewers,
        native_total_views: totalViews,
        source_mode: "studio_manual",
        last_synced_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        updated_by: auth.userId,
      },
      "resolution=merge-duplicates,return=representation",
    );

    if (!saveRes.ok) {
      sendJson(res, saveRes.status || 500, {
        ok: false,
        error: saveRes.errorText || "Failed to update native platform live viewer count.",
      });
      return;
    }

    const report = await buildAdminAudienceReport({
      supabaseUrl,
      dbKey: adminDbKey,
      userId: auth.userId,
      syncExternalApis: false,
    });
    sendJson(res, 200, report);
    return;
  }

  sendJson(res, 400, { ok: false, error: `Unsupported action: ${action}` });
}
