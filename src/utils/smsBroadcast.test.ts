import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  SMS_SENDER_ID,
  buildOnlineMigrationSmsMessage,
  calculateSmsSegmentInfo,
  chunkBroadcastItems,
  formatBmsRecipientPhone,
  inspectRecipientsPhones,
  invertAttendeeSelection,
  normalizePhoneToE164,
  prepareSmsDeliveryReportRows,
  renderSmsTemplate,
  selectAttendeeIdsByPreset,
  validateBroadcastTargetLink,
} from "./smsBroadcast";

describe("smsBroadcast utilities", () => {
  it("normalizes Ghana local, country-code, and international numbers cleanly and formats BMS recipients", () => {
    assert.equal(SMS_SENDER_ID, "KSW2026");

    const local = normalizePhoneToE164("0241234567");
    assert.equal(local.ok, true);
    assert.equal(local.e164, "+233241234567");
    assert.equal(formatBmsRecipientPhone(local.e164), "0241234567");

    assert.equal(normalizePhoneToE164("233201234567").e164, "+233201234567");
    assert.equal(normalizePhoneToE164("(+233) 024-123-4567").e164, "+233241234567");
    assert.equal(normalizePhoneToE164("00233551234567").e164, "+233551234567");

    const intl = normalizePhoneToE164("+44 7911 123456");
    assert.equal(intl.ok, true);
    assert.equal(intl.e164, "+447911123456");
    assert.equal(formatBmsRecipientPhone(intl.e164), "447911123456");
  });

  it("rejects empty, short, and malformed numbers as Invalid Phone", () => {
    for (const bad of ["", "   ", "12345", "024123", "+23324", "abcde", "0000000000"]) {
      const res = normalizePhoneToE164(bad);
      assert.equal(res.ok, false, `Expected failure for ${bad}`);
      assert.equal(res.error, "Invalid Phone");
    }
  });

  it("validates http/https broadcast links and rejects unsafe schemes", () => {
    assert.equal(validateBroadcastTargetLink("https://youtube.com/live/ksw2026").ok, true);
    assert.equal(validateBroadcastTargetLink("javascript:alert(1)").ok, false);
    assert.equal(validateBroadcastTargetLink("youtube.com/live").ok, false);
  });

  it("renders dynamic SMS templates, congratulatory migration SMS, and SMS segment counts", () => {
    const rendered = renderSmsTemplate(
      "Hi {{name}} from {{church}}, watch {{link}} with code {{code}}",
      {
        name: "Ama Boateng",
        church: "Korle Bu Central",
        link: "https://ksw.org/live",
        code: "KSW4821",
      },
    );
    assert.equal(
      rendered,
      "Hi Ama Boateng from Korle Bu Central, watch https://ksw.org/live with code KSW4821",
    );

    const migrationSms = buildOnlineMigrationSmsMessage({
      fullName: "Kwesi Boateng",
      accessCode: "KSW9012",
      streamUrl: "https://ksw.org/live",
    });
    assert.match(migrationSms, /Congratulations Kwesi Boateng!/);
    assert.match(migrationSms, /KSW9012/);
    assert.match(migrationSms, /https:\/\/ksw\.org\/live/);

    const gsmStats = calculateSmsSegmentInfo("Hello KSW2026");
    assert.equal(gsmStats.encoding, "GSM-7");
    assert.equal(gsmStats.segments, 1);

    const longGsm = calculateSmsSegmentInfo("A".repeat(165));
    assert.equal(longGsm.segments, 2);
  });

  it("handles presets, invert selection, deduplication, chunking, and CSV formatting", () => {
    const attendees = [
      { id: "1", full_name: "A", phone: "0241111111", confirmed: true, category: "general", church_id: "c1", churches: { is_external: false } },
      { id: "2", full_name: "B", phone: "+233241111111", confirmed: true, category: "dignitary", church_id: "c1", churches: { is_external: false } },
      { id: "3", full_name: "C", phone: "0202222222", confirmed: false, category: "general", church_id: "c2", churches: { is_external: true } },
      { id: "4", full_name: "Bad", phone: "999", confirmed: true, category: "general", church_id: "c1", churches: { is_external: false } },
    ];

    assert.deepEqual(selectAttendeeIdsByPreset(attendees, "dignitaries").map((a) => a.id), ["2"]);
    assert.deepEqual(selectAttendeeIdsByPreset(attendees, "external_churches").map((a) => a.id), ["3"]);
    assert.deepEqual([...invertAttendeeSelection(["1", "2", "3"], ["1"])], ["2", "3"]);

    const inspected = inspectRecipientsPhones(attendees);
    assert.equal(inspected.validCount, 2);
    assert.equal(inspected.invalidCount, 1);

    assert.equal(chunkBroadcastItems(Array.from({ length: 32 }, (_, i) => i), 15).length, 3);
    const csvRows = prepareSmsDeliveryReportRows([
      {
        id: "m1",
        attendee_name: "Ama",
        phone_raw: "0241111111",
        phone_e164: "+233241111111",
        rendered_message: "Test",
        status: "sent",
        provider_message_id: "bms-1",
      },
    ]);
    assert.equal(csvRows[0]["Normalized Phone"], "+233241111111");
    assert.equal(csvRows[0].Status, "sent");
  });
});
