import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_PROGRAM_DATE_YMD,
  REMINDER_MILESTONE_DAYS,
  extractProgramDateYmd,
  getDaysUntilProgram,
  getDueReminderMilestone,
  isReminderMilestoneDays,
  renderOnlineCountdownReminderEmail,
} from "./onlineReminders.ts";

test("REMINDER_MILESTONE_DAYS matches 10, 8, 6, 4, 2, 1 days", () => {
  assert.deepEqual([...REMINDER_MILESTONE_DAYS], [10, 8, 6, 4, 2, 1]);
  for (const d of [10, 8, 6, 4, 2, 1]) {
    assert.equal(isReminderMilestoneDays(d), true);
  }
  for (const d of [11, 9, 7, 5, 3, 0, -1]) {
    assert.equal(isReminderMilestoneDays(d), false);
  }
});

test("getDaysUntilProgram and getDueReminderMilestone calculate Accra calendar milestones", () => {
  assert.equal(getDaysUntilProgram(new Date("2026-12-08T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), 10);
  assert.equal(getDueReminderMilestone(new Date("2026-12-08T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), 10);
  assert.equal(getDueReminderMilestone(new Date("2026-12-09T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), null);
  assert.equal(getDueReminderMilestone(new Date("2026-12-10T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), 8);
  assert.equal(getDueReminderMilestone(new Date("2026-12-12T23:55:00Z"), DEFAULT_PROGRAM_DATE_YMD), 6);
  assert.equal(getDueReminderMilestone(new Date("2026-12-14T12:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), 4);
  assert.equal(getDueReminderMilestone(new Date("2026-12-16T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), 2);
  assert.equal(getDueReminderMilestone(new Date("2026-12-17T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), 1);
  assert.equal(getDueReminderMilestone(new Date("2026-12-18T08:00:00Z"), DEFAULT_PROGRAM_DATE_YMD), null);
});

test("extractProgramDateYmd handles ISO timestamps, plain dates, and empty fallbacks", () => {
  assert.equal(extractProgramDateYmd("2026-12-18T17:00:00Z"), "2026-12-18");
  assert.equal(extractProgramDateYmd("2026-12-20"), "2026-12-20");
  assert.equal(extractProgramDateYmd(null), DEFAULT_PROGRAM_DATE_YMD);
});

test("renderOnlineCountdownReminderEmail includes days left, KSW code, and check-in instructions", () => {
  const email = renderOnlineCountdownReminderEmail({
    fullName: "Grace <Script> Mensah",
    accessCode: "ksw4829",
    daysLeft: 1,
    siteUrl: "https://korlebustandsinworship.org",
  });

  assert.match(email.subject, /^1 Day Left!/);
  assert.match(email.subject, /KSW4829/);
  assert.match(email.html, /1 Day Until We Stand in Worship!/);
  assert.match(email.html, /KSW4829/);
  assert.match(email.html, /Verify Code &amp; Watch Live/);
  assert.match(email.html, /https:\/\/korlebustandsinworship\.org\/live\?code=KSW4829/);
  assert.equal(email.html.includes("<Script>"), false);
  assert.match(email.text, /1 day remaining/i);
  assert.match(email.text, /KSW4829/);
});
