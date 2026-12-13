import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildTrackedPlatformLink,
  combineCrossPlatformAudience,
  detectReferralPlatform,
} from "./liveAudience";
import { summarizeOnlineAttendance } from "./onlineAttendance";

describe("liveAudience cross-platform tracking helpers", () => {
  it("detects stream platform automatically from query parameters, click IDs, and referrer", () => {
    assert.equal(detectReferralPlatform("?platform=youtube", ""), "YouTube");
    assert.equal(detectReferralPlatform("?utm_source=tiktok", ""), "TikTok");
    assert.equal(detectReferralPlatform("?fbclid=IwAR123", ""), "Facebook");
    assert.equal(detectReferralPlatform("", "https://l.instagram.com/"), "Instagram");
    assert.equal(detectReferralPlatform("", "https://t.me/ksw_channel"), "Telegram");
    assert.equal(detectReferralPlatform("", "https://youtu.be/abc"), "YouTube");
    assert.equal(detectReferralPlatform("", ""), "Website");
  });

  it("builds tracked share links per platform", () => {
    assert.equal(
      buildTrackedPlatformLink("https://korlebustandsinworship.org/", "Website"),
      "https://korlebustandsinworship.org/live",
    );
    assert.equal(
      buildTrackedPlatformLink("https://korlebustandsinworship.org", "YouTube"),
      "https://korlebustandsinworship.org/live?platform=youtube",
    );
  });

  it("combines active link watchers, native API stream viewers, and code check-ins accurately", () => {
    const onlineSummary = summarizeOnlineAttendance(
      [
        {
          id: "reg-1",
          full_name: "Grace Mensah",
          email: "grace@example.com",
          phone: "0240001111",
          residential_address: "Accra",
          social_platform: "YouTube",
          social_handle: "@grace",
          access_code: "KSW1234",
          confirmed: true,
          attended: true,
          connected_platform: "YouTube",
          created_at: "2026-12-13T10:00:00Z",
        },
      ],
      [
        {
          id: "p-1",
          viewer_key: "v-ext",
          platform: "Facebook",
          source_type: "platform_link",
        },
      ],
    );

    const unified = combineCrossPlatformAudience({
      onlineSummary,
      linkWatchersByPlatform: { Website: 14, YouTube: 9, Facebook: 5 },
      nativeMetrics: [
        {
          platform: "YouTube",
          native_live_viewers: 120,
          native_total_views: 540,
          source_mode: "auto_api",
        },
        {
          platform: "Instagram",
          native_live_viewers: 45,
          source_mode: "studio_manual",
        },
      ],
    });

    assert.equal(unified.totalLinkWatchersNow, 28);
    assert.equal(unified.totalNativeLiveViewers, 165);
    assert.equal(unified.totalWatchingLiveNow, 193);
    assert.equal(unified.totalCodeVerified, 1);
    assert.equal(unified.totalExternalCheckIns, 1);

    const yt = unified.platforms.find((p) => p.platform === "YouTube");
    assert.equal(yt?.linkActiveNow, 9);
    assert.equal(yt?.nativeLiveViewers, 120);
    assert.equal(yt?.sourceMode, "auto_api");
  });
});
