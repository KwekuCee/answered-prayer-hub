import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  EMAIL_THEME,
  escapeAlertHtml,
  expandForwardRecipients,
  filterVerifiedChurchAdminEmails,
  renderAttendeeAlertEmail,
  renderAttendeeWelcomeEmail,
} from "./churchAlertEmail.ts";

describe("churchAlertEmail utilities", () => {
  it("renders single attendee alert with dark navy & gold branding, logo, Name, Contact, Inviter, Church", () => {
    const email = renderAttendeeAlertEmail({
      churchName: "Grace Sanctuary <Korle Bu>",
      inviterName: "Elder Mensah",
      adminName: "Pastor Daniel",
      attendees: [{ fullName: "Ama <script>alert(1)</script> Boateng", phone: "+233 24 555 0101" }],
      siteUrl: "https://korlebustandsinworship.org",
    });

    assert.match(email.subject, /Grace Sanctuary <Korle Bu>: New attendee registered/);
    assert.ok(email.html.includes(EMAIL_THEME.surface));
    assert.ok(email.html.includes(EMAIL_THEME.panel));
    assert.ok(email.html.includes(EMAIL_THEME.gold));
    assert.ok(email.html.includes("https://korlebustandsinworship.org/images/email-logo.webp"));
    assert.ok(email.html.includes("Elder Mensah"));
    assert.ok(email.html.includes("+233 24 555 0101"));
    assert.ok(email.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    assert.ok(!email.html.includes("<script>alert(1)</script>"));
    assert.ok(email.text.includes("Church: Grace Sanctuary <Korle Bu>"));
    assert.ok(email.text.includes("Inviter: Elder Mensah"));
    assert.ok(email.text.includes("Contact: +233 24 555 0101"));
  });

  it("renders batch phonebook import alert listing imported contacts cleanly and truncating > 25 safely", () => {
    const attendees = Array.from({ length: 30 }, (_, idx) => ({
      fullName: `Contact ${idx + 1}`,
      phone: `02400000${String(idx + 1).padStart(2, "0")}`,
    }));

    const email = renderAttendeeAlertEmail({
      churchName: "Central Cathedral",
      inviterName: "Self-Invite",
      attendees,
      siteUrl: "https://korlebustandsinworship.org/",
    });

    assert.equal(
      email.subject,
      "Central Cathedral: 30 new attendees registered (Self-Invite)",
    );
    assert.ok(email.html.includes("30 New Attendees Registered"));
    assert.ok(email.html.includes("Contact 25"));
    assert.ok(!email.html.includes(">Contact 26<"));
    assert.ok(email.html.includes("+ 5 additional imported contacts recorded in your portal"));
    assert.ok(email.html.includes("Self-Invite"));
  });

  it("filters verified church administrators strictly by churchId + super_admin without cross-church leaks", () => {
    const recipients = filterVerifiedChurchAdminEmails({
      churchId: "church-1",
      profiles: [
        { user_id: "u1", email: "admin1@church1.org", full_name: "Admin One", church_id: "church-1" },
        { user_id: "u2", email: "admin2@church2.org", full_name: "Other Church Admin", church_id: "church-2" },
        { user_id: "u3", email: "super@ksw.org", full_name: "Super Admin", church_id: null },
        { user_id: "u4", email: "norole@church1.org", full_name: "No Role User", church_id: "church-1" },
      ],
      roles: [
        { user_id: "u1", role: "church_admin" },
        { user_id: "u2", role: "church_admin" },
        { user_id: "u3", role: "super_admin" },
      ],
      churchPastorEmail: "pastor@church1.org",
      churchPastorName: "Rev. Yaw",
    });

    assert.deepEqual(
      recipients.map((r) => r.email),
      ["admin1@church1.org", "super@ksw.org", "pastor@church1.org"],
    );
  });

  it("copies semefatetteh@gmail.com whenever programs@kolebustandsinworship.online is in recipients", () => {
    assert.deepEqual(expandForwardRecipients(["programs@kolebustandsinworship.online"]), [
      "programs@kolebustandsinworship.online",
      "semefatetteh@gmail.com",
    ]);
    assert.deepEqual(expandForwardRecipients(["other@church.org"]), ["other@church.org"]);
  });

  it("renders welcome email with dark navy & gold branding and no legacy external logo", () => {
    const welcome = renderAttendeeWelcomeEmail({
      fullName: "Kofi",
      churchName: "Hope Chapel",
      inviterName: "Self-Invite",
    });
    assert.ok(welcome.html.includes(EMAIL_THEME.surface));
    assert.ok(welcome.html.includes(EMAIL_THEME.gold));
    assert.ok(!welcome.html.includes("answered-prayer-hub"));
    assert.equal(escapeAlertHtml(`"test"`), "&quot;test&quot;");
  });
});
