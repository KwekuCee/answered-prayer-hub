export const DEFAULT_PROGRAMS_EMAIL = "programs@kolebustandsinworship.online";
export const DEFAULT_FORWARD_TO_EMAIL = "semefatetteh@gmail.com";

export interface InboundEmailRecord {
  email_id?: string;
  from: string;
  to: string[];
  cc?: string[];
  reply_to?: string[];
  subject?: string;
  html?: string | null;
  text?: string | null;
  message_id?: string | null;
  created_at?: string | null;
}

export interface ForwardedEmailEnvelope {
  to: [string];
  reply_to: string[];
  subject: string;
  html: string;
  text: string;
}

function escapeHtml(value: unknown): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, (ch) => entities[ch] ?? ch);
}

export function normalizeEmailAddress(raw: string): string {
  const input = String(raw ?? "").trim();
  if (!input) return "";
  const angleMatch = input.match(/<([^<>]+)>/);
  const extracted = angleMatch ? angleMatch[1] : input;
  return extracted.trim().toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  const normalized = normalizeEmailAddress(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

export function matchesProgramsMailbox(
  recipients: string[],
  programsEmail = DEFAULT_PROGRAMS_EMAIL,
): boolean {
  const target = normalizeEmailAddress(programsEmail);
  if (!target) return false;
  return (recipients || []).some((entry) => normalizeEmailAddress(entry) === target);
}

export function expandProgramForwardRecipients(
  recipients: string[],
  programsEmail = DEFAULT_PROGRAMS_EMAIL,
  forwardToEmail = DEFAULT_FORWARD_TO_EMAIL,
): string[] {
  const cleanRecipients = Array.from(
    new Set((recipients || []).map((r) => String(r ?? "").trim()).filter(Boolean)),
  );
  const forwardNorm = normalizeEmailAddress(forwardToEmail);
  if (
    forwardNorm &&
    matchesProgramsMailbox(cleanRecipients, programsEmail) &&
    !cleanRecipients.some((r) => normalizeEmailAddress(r) === forwardNorm)
  ) {
    cleanRecipients.push(forwardToEmail.trim());
  }
  return cleanRecipients;
}

export function buildForwardedEmailEnvelope(
  inbound: InboundEmailRecord,
  programsEmail = DEFAULT_PROGRAMS_EMAIL,
  forwardToEmail = DEFAULT_FORWARD_TO_EMAIL,
): ForwardedEmailEnvelope {
  const safeForwardTo = isValidEmailAddress(forwardToEmail)
    ? normalizeEmailAddress(forwardToEmail)
    : DEFAULT_FORWARD_TO_EMAIL;
  const rawSubject = String(inbound.subject ?? "(No Subject)").replace(/[\r\n]+/g, " ").trim();
  const subject = `[Programs Copy] ${rawSubject}`.slice(0, 200);

  const originalReplyTos = (inbound.reply_to || [])
    .map((addr) => normalizeEmailAddress(addr))
    .filter(isValidEmailAddress);
  const normalizedFrom = normalizeEmailAddress(inbound.from);
  const replyToList =
    originalReplyTos.length > 0
      ? originalReplyTos
      : isValidEmailAddress(normalizedFrom)
        ? [normalizedFrom]
        : [];

  const toSummary = (inbound.to || []).join(", ") || programsEmail;
  const ccSummary = (inbound.cc || []).filter(Boolean).join(", ");
  const plainBody = String(inbound.text ?? "").trim();
  const safeHtmlBody = inbound.html
    ? String(inbound.html)
    : `<pre style="white-space:pre-wrap;font-family:inherit;margin:0;">${escapeHtml(plainBody || "(Empty message body)")}</pre>`;

  const bannerHtml = `
    <div style="margin:0 0 18px;padding:14px 16px;border-radius:10px;background:#0d121d;border:1px solid #232d42;color:#f1efe9;font-family:Arial,sans-serif;font-size:13px;line-height:1.55;">
      <div style="color:#d4af37;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;font-size:11px;margin-bottom:6px;">
        Forwarded Copy &middot; ${escapeHtml(programsEmail)}
      </div>
      <div><strong>From:</strong> ${escapeHtml(inbound.from || "Unknown sender")}</div>
      <div><strong>To:</strong> ${escapeHtml(toSummary)}</div>
      ${ccSummary ? `<div><strong>CC:</strong> ${escapeHtml(ccSummary)}</div>` : ""}
      <div><strong>Subject:</strong> ${escapeHtml(rawSubject)}</div>
      ${inbound.message_id ? `<div><strong>Message-ID:</strong> ${escapeHtml(inbound.message_id)}</div>` : ""}
    </div>
  `.trim();

  const html = `
    <div style="font-family:Arial,sans-serif;color:#111827;">
      ${bannerHtml}
      <div style="padding:12px 4px;">${safeHtmlBody}</div>
    </div>
  `.trim();

  const text = [
    `Forwarded copy from ${programsEmail}`,
    `From: ${inbound.from || "Unknown sender"}`,
    `To: ${toSummary}`,
    ...(ccSummary ? [`CC: ${ccSummary}`] : []),
    `Subject: ${rawSubject}`,
    "---",
    plainBody || "(See HTML message content)",
  ].join("\n");

  return {
    to: [safeForwardTo],
    reply_to: replyToList,
    subject,
    html,
    text,
  };
}

function decodeBase64Bytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function encodeBase64Bytes(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifySvixSignature(params: {
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  rawBody: string;
  secret: string;
  nowSeconds?: number;
  toleranceSeconds?: number;
}): Promise<boolean> {
  const {
    svixId,
    svixTimestamp,
    svixSignature,
    rawBody,
    secret,
    nowSeconds = Math.floor(Date.now() / 1000),
    toleranceSeconds = 300,
  } = params;

  if (!svixId || !svixTimestamp || !svixSignature || !secret) {
    return false;
  }

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowSeconds - tsNum) > toleranceSeconds) {
    return false;
  }

  const secretKeyPart = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  let keyBytes: Uint8Array;
  try {
    keyBytes = decodeBase64Bytes(secretKeyPart);
  } catch {
    return false;
  }

  const signedContent = `${svixId}.${svixTimestamp}.${rawBody}`;
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(keyBytes).buffer,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sigBuf = await crypto.subtle.sign(
    "HMAC",
    cryptoKey,
    new TextEncoder().encode(signedContent),
  );
  const expectedSig = encodeBase64Bytes(new Uint8Array(sigBuf));

  const candidateTokens = svixSignature
    .split(/\s+/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  for (const token of candidateTokens) {
    const [version, sig] = token.split(",", 2);
    if (version === "v1" && sig && constantTimeEqual(sig, expectedSig)) {
      return true;
    }
  }

  return false;
}
