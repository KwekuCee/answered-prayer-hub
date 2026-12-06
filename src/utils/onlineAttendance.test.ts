import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ONLINE_ADMIN_ALERT_RECIPIENTS,
  buildGoogleMapsPinUrl,
  extractPlatformFromSearch,
  formatSocialHandle,
  generateKswCodeCandidate,
  isValidKswAccessCode,
  normalizeKswAccessCode,
  normalizeStreamPlatform,
  summarizeOnlineAttendance,
  validateOnlineRegistrationInput,
} from "./onlineAttendance";

describe("onlineAttendance utilities", () => {
  it("normalizes and validates KSW 4-digit access codes", () => {
    assert.equal(normalizeKswAccessCode(" ksw 4829 "), "KSW4829");
    assert.equal(normalizeKswAccessCode("KSW-0042"), "KSW0042");
    assert.equal(normalizeKswAccessCode("4829"), "KSW4829");
    assert.equal(isValidKswAccessCode("KSW4829"), true);
    assert.equal(isValidKswAccessCode("4829"), true);
    assert.equal(isValidKswAccessCode("KSW482"), false);
    assert.equal(isValidKswAccessCode("ABC1234"), false);
  });

  it("generates zero-padded KSWXXXX candidates", () => {
    assert.equal(generateKswCodeCandidate(() => 0), "KSW0000");
    assert.equal(generateKswCodeCandidate(() => 0.0429), "KSW0429");
    assert.equal(generateKswCodeCandidate(() => 0.9999), "KSW9999");
  });

  it("validates registration fields and formats handles cleanly", () => {
    const result = validateOnlineRegistrationInput({
      fullName: "Grace Mensah",
      email: "GRACE@Example.com",
      phone: "+233244123456",
      residentialAddress: "Korle Bu, Accra, Ghana",
      latitude: 5.5376123,
      longitude: -0.2274567,
      socialPlatform: "Instagram",
      socialHandle: "gracemensah",
      preferredStreamPlatform: "youtube",
    });

    assert.equal(result.ok, true);
    if (result.ok) {
      assert.equal(result.data.email, "grace@example.com");
      assert.equal(result.data.socialHandle, "@gracemensah");
      assert.equal(result.data.preferredStreamPlatform, "YouTube");
      assert.equal(result.data.latitude, 5.537612);
      assert.equal(result.data.longitude, -0.227457);
    }

    assert.equal(formatSocialHandle("0244123456", "WhatsApp"), "0244123456");
    assert.equal(
      validateOnlineRegistrationInput({
        fullName: "A",
        email: "bad-email",
        phone: "12",
        residentialAddress: "",
        socialPlatform: "",
        socialHandle: "",
      }).ok,
      false,
    );
  });

  it("normalizes streaming platforms and URL tracking params", () => {
    assert.equal(normalizeStreamPlatform("yt"), "YouTube");
    assert.equal(normalizeStreamPlatform("ig"), "Instagram");
    assert.equal(normalizeStreamPlatform("tiktok"), "TikTok");
    assert.equal(normalizeStreamPlatform("tg"), "Telegram");
    assert.equal(extractPlatformFromSearch("?platform=instagram"), "Instagram");
    assert.equal(extractPlatformFromSearch("?utm_source=tiktok"), "TikTok");
    assert.equal(extractPlatformFromSearch("?code=KSW1234"), null);
  });

  it("summarizes online registrations, attendance, and platform counts without double counting", () => {
    const summary = summarizeOnlineAttendance(
      [
        {
          id: "reg-1",
          full_name: "Grace Mensah",
          email: "grace@example.com",
          phone: "0244000001",
          residential_address: "Accra",
          social_platform: "YouTube",
          social_handle: "@grace",
          preferred_stream_platform: "YouTube",
          access_code: "KSW1234",
          confirmed: true,
          attended: true,
          connected_platform: "YouTube",
          created_at: "2026-12-06T01:00:00Z",
        },
        {
          id: "reg-2",
          full_name: "Daniel Osei",
          email: "daniel@example.com",
          phone: "0244000002",
          residential_address: "Kumasi",
          social_platform: "Telegram",
          social_handle: "@daniel",
          preferred_stream_platform: "Telegram",
          access_code: "KSW5678",
          confirmed: true,
          attended: false,
          created_at: "2026-12-06T01:05:00Z",
        },
      ],
      [
        {
          id: "part-1",
          name: "Grace Mensah",
          platform: "YouTube",
          online_registrant_id: "reg-1",
          source_type: "stream_code",
          access_code: "KSW1234",
        },
        {
          id: "part-2",
          name: "TikTok Viewer",
          platform: "TikTok",
          source_type: "platform_link",
        },
      ],
    );

    assert.equal(summary.totalRegistered, 2);
    assert.equal(summary.totalConfirmed, 2);
    assert.equal(summary.totalAttended, 1);
    assert.equal(summary.pendingWatchCount, 1);
    const yt = summary.platformBreakdown.find((p) => p.platform === "YouTube");
    const tt = summary.platformBreakdown.find((p) => p.platform === "TikTok");
    assert.equal(yt?.connectedCount, 1);
    assert.equal(tt?.connectedCount, 1);
    assert.equal(tt?.linkParticipantsCount, 1);
  });

  it("pins exact admin alert recipients and maps search links", () => {
    assert.deepEqual([...ONLINE_ADMIN_ALERT_RECIPIENTS], [
      "essilfiem3@gmail.com",
      "semefatetteh@gmail.com",
    ]);
    assert.equal(
      buildGoogleMapsPinUrl(5.5376, -0.2274, "Korle Bu"),
      "https://www.google.com/maps/search/?api=1&query=5.537600,-0.227400",
    );
  });
});
