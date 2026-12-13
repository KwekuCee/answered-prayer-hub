import {
  STREAM_PLATFORMS,
  extractPlatformFromSearch,
  normalizeStreamPlatform,
  type OnlineAttendanceSummary,
  type StreamPlatform,
} from "./onlineAttendance";

export type PlatformMetricSourceMode = "auto_api" | "studio_manual" | "link_only";

export interface PlatformAudienceMetric {
  platform: StreamPlatform;
  /** Live sessions currently open on /live attributed to this platform link */
  linkActiveNow: number;
  /** Real-time native concurrent viewers fetched via API (YouTube/Facebook) or live studio count */
  nativeLiveViewers: number;
  /** Optional cumulative view counter from native stream API */
  nativeTotalViews: number;
  /** Code-verified check-ins + platform link check-ins recorded in DB */
  recordedParticipants: number;
  /** How nativeLiveViewers was obtained */
  sourceMode: PlatformMetricSourceMode;
  lastSyncedAt?: string | null;
}

export interface UnifiedLiveAudienceSummary {
  /** Sum of active /live link sessions right now across all attributed platforms */
  totalLinkWatchersNow: number;
  /** Sum of native concurrent live viewers (YouTube API / Facebook API / studio sync) */
  totalNativeLiveViewers: number;
  /** Total KSW special-code verified registrants */
  totalCodeVerified: number;
  /** Total external platform-link guest check-ins */
  totalExternalCheckIns: number;
  /** Full combined live audience watching right now (your link sessions + native platform streams) */
  totalWatchingLiveNow: number;
  platforms: PlatformAudienceMetric[];
}

export function detectReferralPlatform(
  search: string,
  referrer?: string | null,
): StreamPlatform {
  const fromQuery = extractPlatformFromSearch(search);
  if (fromQuery) return fromQuery;

  const cleanSearch = String(search ?? "").toLowerCase();
  if (cleanSearch.includes("fbclid=")) return "Facebook";
  if (cleanSearch.includes("igshid=")) return "Instagram";
  if (cleanSearch.includes("ttclid=")) return "TikTok";

  const cleanRef = String(referrer ?? "").trim().toLowerCase();
  if (!cleanRef) return "Website";

  if (cleanRef.includes("youtube.com") || cleanRef.includes("youtu.be")) return "YouTube";
  if (cleanRef.includes("instagram.com") || cleanRef.includes("l.instagram.com")) return "Instagram";
  if (cleanRef.includes("tiktok.com")) return "TikTok";
  if (cleanRef.includes("t.me") || cleanRef.includes("telegram.")) return "Telegram";
  if (cleanRef.includes("facebook.com") || cleanRef.includes("fb.com") || cleanRef.includes("m.facebook.com")) {
    return "Facebook";
  }
  return "Website";
}

export function buildTrackedPlatformLink(origin: string, platform: StreamPlatform): string {
  const cleanOrigin = String(origin ?? "").replace(/\/+$/, "");
  if (platform === "Website") {
    return `${cleanOrigin}/live`;
  }
  return `${cleanOrigin}/live?platform=${encodeURIComponent(platform.toLowerCase())}`;
}

export function combineCrossPlatformAudience(params: {
  onlineSummary: OnlineAttendanceSummary;
  linkWatchersByPlatform?: Partial<Record<StreamPlatform, number>>;
  nativeMetrics?: Array<{
    platform: string;
    native_live_viewers?: number | null;
    native_total_views?: number | null;
    source_mode?: string | null;
    last_synced_at?: string | null;
  }>;
}): UnifiedLiveAudienceSummary {
  const { onlineSummary, linkWatchersByPlatform = {}, nativeMetrics = [] } = params;

  const nativeMap = new Map<
    StreamPlatform,
    { live: number; total: number; mode: PlatformMetricSourceMode; syncedAt: string | null }
  >();

  for (const row of nativeMetrics) {
    const plat = normalizeStreamPlatform(row.platform);
    const live = Math.max(0, Number(row.native_live_viewers ?? 0) || 0);
    const total = Math.max(0, Number(row.native_total_views ?? 0) || 0);
    const mode: PlatformMetricSourceMode =
      row.source_mode === "auto_api" || row.source_mode === "studio_manual"
        ? row.source_mode
        : "link_only";
    nativeMap.set(plat, {
      live,
      total,
      mode,
      syncedAt: row.last_synced_at ?? null,
    });
  }

  let totalLinkWatchersNow = 0;
  let totalNativeLiveViewers = 0;

  const platforms: PlatformAudienceMetric[] = STREAM_PLATFORMS.map((platform) => {
    const linkActiveNow = Math.max(0, Number(linkWatchersByPlatform[platform] ?? 0) || 0);
    const native = nativeMap.get(platform);
    const nativeLiveViewers = native?.live ?? 0;
    const breakdown = onlineSummary.platformBreakdown.find((b) => b.platform === platform);

    totalLinkWatchersNow += linkActiveNow;
    totalNativeLiveViewers += nativeLiveViewers;

    return {
      platform,
      linkActiveNow,
      nativeLiveViewers,
      nativeTotalViews: native?.total ?? 0,
      recordedParticipants: breakdown?.connectedCount ?? 0,
      sourceMode: native?.mode ?? "link_only",
      lastSyncedAt: native?.syncedAt ?? null,
    };
  });

  const totalExternalCheckIns = onlineSummary.platformBreakdown
    .filter((b) => b.platform !== "Website")
    .reduce((sum, b) => sum + b.linkParticipantsCount, 0);

  return {
    totalLinkWatchersNow,
    totalNativeLiveViewers,
    totalCodeVerified: onlineSummary.totalAttended,
    totalExternalCheckIns,
    totalWatchingLiveNow: totalLinkWatchersNow + totalNativeLiveViewers,
    platforms: platforms.sort(
      (a, b) =>
        b.linkActiveNow + b.nativeLiveViewers + b.recordedParticipants -
        (a.linkActiveNow + a.nativeLiveViewers + a.recordedParticipants),
    ),
  };
}
