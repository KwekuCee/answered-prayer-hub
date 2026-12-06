import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  renderOnlineRegistrationAdminAlertEmail,
  renderOnlineRegistrationConfirmationEmail,
} from "./onlineAttendanceEmail";

describe("onlineAttendanceEmail", () => {
  it("renders congratulatory confirmation email with KSW 4-digit access code", () => {
    const email = renderOnlineRegistrationConfirmationEmail({
      fullName: "Esi Boateng <VIP>",
      email: "esi@example.com",
      accessCode: "KSW4829",
      residentialAddress: "Dansoman, Accra",
      socialPlatform: "Telegram",
      socialHandle: "@esiboateng",
      preferredStreamPlatform: "YouTube",
    });

    assert.ok(email.subject.includes("KSW4829"));
    assert.ok(email.html.includes("KSW4829"));
    assert.ok(email.html.includes("Congratulations, Esi Boateng &lt;VIP&gt;!"));
    assert.ok(email.html.includes("/live?code=KSW4829"));
    assert.ok(email.text.includes("KSW4829"));
    assert.ok(!email.html.includes("<VIP>"));
  });

  it("renders admin alert email with full registrant details and map coordinates", () => {
    const alert = renderOnlineRegistrationAdminAlertEmail({
      fullName: "Kofi Appiah",
      email: "kofi@example.com",
      phone: "+233201234567",
      residentialAddress: "Tema Community 5, Ghana",
      latitude: 5.6698,
      longitude: -0.0166,
      socialPlatform: "TikTok",
      socialHandle: "@kofiappiah",
      preferredStreamPlatform: "TikTok",
      prayerExpectation: "Healing & Revival",
      accessCode: "KSW9012",
    });

    assert.ok(alert.subject.includes("Kofi Appiah"));
    assert.ok(alert.subject.includes("KSW9012"));
    assert.ok(alert.html.includes("Auto-Confirmed Online Registration"));
    assert.ok(alert.html.includes("TikTok — @kofiappiah"));
    assert.ok(alert.html.includes("5.669800,-0.016600"));
    assert.ok(alert.html.includes("/super-admin"));
  });
});
