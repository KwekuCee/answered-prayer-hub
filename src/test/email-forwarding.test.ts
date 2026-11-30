import { describe, expect, it } from "vitest";
import {
  DEFAULT_FORWARD_TO_EMAIL,
  DEFAULT_PROGRAMS_EMAIL,
  buildForwardedEmailEnvelope,
  expandProgramForwardRecipients,
  matchesProgramsMailbox,
  normalizeEmailAddress,
  verifySvixSignature,
} from "../../supabase/functions/_shared/email-forwarding";

describe("programs email forwarding helpers", () => {
  it("normalizes formatted email addresses and detects programs@kolebustandsinworship.online", () => {
    expect(normalizeEmailAddress("Programs <Programs@KolebuStandsInWorship.online>")).toBe(
      DEFAULT_PROGRAMS_EMAIL,
    );
    expect(matchesProgramsMailbox(["other@example.com", "Programs@kolebustandsinworship.online"])).toBe(true);
    expect(matchesProgramsMailbox(["other@example.com"])).toBe(false);
  });

  it("adds semefatetteh@gmail.com copy whenever recipients include programs@kolebustandsinworship.online", () => {
    expect(expandProgramForwardRecipients([DEFAULT_PROGRAMS_EMAIL])).toEqual([
      DEFAULT_PROGRAMS_EMAIL,
      DEFAULT_FORWARD_TO_EMAIL,
    ]);
    expect(
      expandProgramForwardRecipients([DEFAULT_PROGRAMS_EMAIL, DEFAULT_FORWARD_TO_EMAIL]),
    ).toEqual([DEFAULT_PROGRAMS_EMAIL, DEFAULT_FORWARD_TO_EMAIL]);
    expect(expandProgramForwardRecipients(["admin@church.org"])).toEqual(["admin@church.org"]);
  });

  it("builds XSS-safe forwarded email envelopes preserving original reply-to sender", () => {
    const envelope = buildForwardedEmailEnvelope({
      from: "Visitor <visitor@example.com>",
      to: [DEFAULT_PROGRAMS_EMAIL],
      subject: "Prayer Inquiry\r\nInjectedHeader: bad",
      text: "Hello team <script>alert(1)</script>",
      message_id: "<msg-1@example.com>",
    });

    expect(envelope.to).toEqual([DEFAULT_FORWARD_TO_EMAIL]);
    expect(envelope.reply_to).toEqual(["visitor@example.com"]);
    expect(envelope.subject).toBe("[Programs Copy] Prayer Inquiry InjectedHeader: bad");
    expect(envelope.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(envelope.html).not.toContain("<script>");
    expect(envelope.text).toContain(DEFAULT_PROGRAMS_EMAIL);
  });

  it("verifies valid Svix HMAC-SHA256 signatures and fails closed on tampered or missing secrets", async () => {
    const rawSecretBytes = new TextEncoder().encode("test-webhook-signing-key-32bytes");
    const b64Secret = `whsec_${btoa(String.fromCharCode(...rawSecretBytes))}`;
    const svixId = "msg_12345";
    const nowSec = 1_760_000_000;
    const svixTimestamp = String(nowSec);
    const rawBody = JSON.stringify({ type: "email.received", data: { email_id: "em_1" } });

    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      rawSecretBytes,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const sigBuf = await crypto.subtle.sign(
      "HMAC",
      cryptoKey,
      new TextEncoder().encode(`${svixId}.${svixTimestamp}.${rawBody}`),
    );
    const validSig = `v1,${btoa(String.fromCharCode(...new Uint8Array(sigBuf)))}`;

    expect(
      await verifySvixSignature({
        svixId,
        svixTimestamp,
        svixSignature: validSig,
        rawBody,
        secret: b64Secret,
        nowSeconds: nowSec,
      }),
    ).toBe(true);

    expect(
      await verifySvixSignature({
        svixId,
        svixTimestamp,
        svixSignature: validSig,
        rawBody: `${rawBody} `,
        secret: b64Secret,
        nowSeconds: nowSec,
      }),
    ).toBe(false);

    expect(
      await verifySvixSignature({
        svixId,
        svixTimestamp,
        svixSignature: validSig,
        rawBody,
        secret: "",
        nowSeconds: nowSec,
      }),
    ).toBe(false);
  });
});
