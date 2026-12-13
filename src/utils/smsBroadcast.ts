export const SMS_SENDER_ID = "KSW2026" as const;

export type SmsPresetKey =
  | "selected"
  | "all_confirmed"
  | "dignitaries"
  | "external_churches"
  | "filtered_church"
  | "all_attendees";

export interface SmsAttendeeCandidate {
  id: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  location?: string | null;
  confirmed?: boolean | null;
  category?: string | null;
  church_id?: string | null;
  access_code?: string | null;
  program_id?: string | null;
  churches?: {
    id?: string | null;
    name?: string | null;
    is_external?: boolean | null;
  } | null;
}

export interface NormalizedPhoneResult {
  ok: boolean;
  raw: string;
  e164: string;
  error?: string;
}

export interface SmsTemplateVariables {
  name?: string | null;
  link?: string | null;
  code?: string | null;
  church?: string | null;
}

export interface SmsMessageReportRow {
  id: string;
  attendee_id?: string | null;
  attendee_name?: string | null;
  phone_raw: string;
  phone_e164: string;
  rendered_message: string;
  status: "pending" | "sent" | "delivered" | "failed" | string;
  provider_message_id?: string | null;
  error_message?: string | null;
  sent_at?: string | null;
  created_at?: string | null;
}

export interface SmsTemplatePreset {
  id: string;
  label: string;
  title: string;
  body: string;
}

export const SMS_TEMPLATE_PRESETS: readonly SmsTemplatePreset[] = [
  {
    id: "live-stream-link",
    label: "Live Stream & Access Code",
    title: "Korle Bu Stands in Worship 2026 — Live Stream SMS",
    body: [
      "Hello {{name}}, 100% Answered Prayer (KSW 2026) is live!",
      "Watch here: {{link}}",
      "Access code: {{code}}. God bless you!",
    ].join(" "),
  },
  {
    id: "church-delegation-reminder",
    label: "Church Delegation Reminder",
    title: "KSW 2026 — Church Delegation Alert",
    body: [
      "Greetings {{name}}, we welcome {{church}} to KSW 2026.",
      "Stream link: {{link}} | Ref: {{code}}. See you in His presence!",
    ].join(" "),
  },
  {
    id: "vip-protocol-alert",
    label: "VIP & Protocol SMS Alert",
    title: "KSW 2026 — VIP & Protocol Alert",
    body: [
      "Dear {{name}}, thank you for partnering with {{church}} for KSW 2026.",
      "Broadcast: {{link}} | Priority Code: {{code}}.",
    ].join(" "),
  },
];

/**
 * Strict E.164 phone sanitizer tailored for Ghana (+233) local and international formats.
 * Examples:
 * - 0241234567 -> +233241234567
 * - 233241234567 -> +233241234567
 * - +2330241234567 -> +233241234567 (strips accidental leading 0 after 233)
 * - (024) 123-4567 -> +233241234567
 */
export function normalizePhoneToE164(rawInput: unknown): NormalizedPhoneResult {
  const raw = String(rawInput ?? "").trim();
  if (!raw) {
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  const stripped = raw.replace(/[^\d+]/g, "");
  if (!stripped) {
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  const hasPlus = stripped.startsWith("+");
  const digitsOnly = stripped.replace(/\+/g, "");

  if (!/^\d+$/.test(digitsOnly)) {
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  // Handle 00 international prefix (e.g. 00233241234567)
  if (!hasPlus && digitsOnly.startsWith("00") && digitsOnly.length >= 10 && digitsOnly.length <= 17) {
    const intl = digitsOnly.slice(2);
    if (intl.startsWith("2330") && intl.length === 13) {
      return { ok: true, raw, e164: `+233${intl.slice(4)}` };
    }
    if (intl.startsWith("233") && intl.length !== 12) {
      return { ok: false, raw, e164: "", error: "Invalid Phone" };
    }
    if (!intl.startsWith("0") && intl.length >= 8 && intl.length <= 15) {
      return { ok: true, raw, e164: `+${intl}` };
    }
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  // Ghana local format: 0XXXXXXXXX (10 digits)
  if (!hasPlus && /^0[1-9]\d{8}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+233${digitsOnly.slice(1)}` };
  }

  // Ghana with accidental leading 0 after country code: (+)2330XXXXXXXXX (13 digits)
  if (/^2330[1-9]\d{8}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+233${digitsOnly.slice(4)}` };
  }

  // Ghana country code format: (+)233XXXXXXXXX (12 digits, local leading non-zero)
  if (digitsOnly.startsWith("233")) {
    if (/^233[1-9]\d{8}$/.test(digitsOnly)) {
      return { ok: true, raw, e164: `+${digitsOnly}` };
    }
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  // Generic E.164 international format when explicit '+' is provided
  if (hasPlus) {
    if (/^[1-9]\d{7,14}$/.test(digitsOnly)) {
      return { ok: true, raw, e164: `+${digitsOnly}` };
    }
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  // Non-Ghana 11-15 digit numbers without '+' (starting with non-zero country code)
  if (/^[1-9]\d{10,14}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+${digitsOnly}` };
  }

  return { ok: false, raw, e164: "", error: "Invalid Phone" };
}

/**
 * Formats an E.164 phone number for the BMS (mNotify) Ghana SMS API:
 * - Ghana numbers (+233XXXXXXXXX) -> local 10-digit "0XXXXXXXXX"
 * - International numbers -> digits without "+"
 */
export function formatBmsRecipientPhone(e164: string): string {
  const clean = String(e164 ?? "").trim();
  if (/^\+233[1-9]\d{8}$/.test(clean)) {
    return `0${clean.slice(4)}`;
  }
  return clean.replace(/^\+/, "");
}

export function validateBroadcastTargetLink(rawUrl: string): {
  ok: boolean;
  url: string;
  error?: string;
} {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) {
    return { ok: false, url: "", error: "Target stream or broadcast link is required." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        ok: false,
        url: "",
        error: "Target link must begin with https:// or http://.",
      };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return {
      ok: false,
      url: "",
      error: "Please enter a valid URL (for example, https://youtube.com/...).",
    };
  }
}

export function deriveAttendeeAccessCode(attendee: {
  id?: string | null;
  access_code?: string | null;
}): string {
  const explicit = String(attendee.access_code ?? "").trim().toUpperCase();
  if (explicit) return explicit;
  const idPart = String(attendee.id ?? "").replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase();
  return idPart ? `KSW-${idPart}` : "KSW-LIVE";
}

export function renderSmsTemplate(
  template: string,
  variables: SmsTemplateVariables,
): string {
  const name = String(variables.name ?? "").trim() || "Friend";
  const link = String(variables.link ?? "").trim();
  const code = String(variables.code ?? "").trim() || "KSW-LIVE";
  const church = String(variables.church ?? "").trim() || "Korle Bu Stands in Worship";

  return String(template ?? "")
    .replace(/\{\{\s*name\s*\}\}/gi, name)
    .replace(/\{\{\s*link\s*\}\}/gi, link)
    .replace(/\{\{\s*code\s*\}\}/gi, code)
    .replace(/\{\{\s*church\s*\}\}/gi, church);
}

export function buildOnlineMigrationSmsMessage(params: {
  fullName: string;
  accessCode: string;
  streamUrl?: string | null;
}): string {
  const name = String(params.fullName ?? "").trim() || "Friend";
  const code = String(params.accessCode ?? "").trim().toUpperCase();
  const url = String(params.streamUrl ?? "").trim();
  const base = `Congratulations ${name}! You have been registered to join Korle Bu Stands in Worship 2026 online. Your access code is ${code}.`;
  return url ? `${base} Watch live: ${url}` : `${base} Enter this code on the Live page to watch.`;
}

export function calculateSmsSegmentInfo(text: string): {
  length: number;
  segments: number;
  perSegmentLimit: number;
  encoding: "GSM-7" | "UCS-2";
} {
  const str = String(text ?? "");
  const length = str.length;
  // Detect non-ASCII characters (emojis, smart quotes, etc.) that switch SMS to UCS-2 (70/67 chars)
  // eslint-disable-next-line no-control-regex
  const hasUnicode = /[^\x00-\x7F]/.test(str);
  if (hasUnicode) {
    const segments = length === 0 ? 0 : length <= 70 ? 1 : Math.ceil(length / 67);
    return { length, segments, perSegmentLimit: length <= 70 ? 70 : 67, encoding: "UCS-2" };
  }
  const segments = length === 0 ? 0 : length <= 160 ? 1 : Math.ceil(length / 153);
  return { length, segments, perSegmentLimit: length <= 160 ? 160 : 153, encoding: "GSM-7" };
}

export function selectAttendeeIdsByPreset<T extends SmsAttendeeCandidate>(
  attendees: readonly T[],
  preset: Exclude<SmsPresetKey, "selected">,
  options?: {
    filteredAttendees?: readonly T[];
    selectedChurchId?: string | null;
    fallbackChurchName?: string | null;
  },
): T[] {
  switch (preset) {
    case "all_confirmed":
      return attendees.filter((a) => Boolean(a.confirmed));
    case "dignitaries":
      return attendees.filter((a) => a.category === "dignitary");
    case "external_churches":
      return attendees.filter((a) => Boolean(a.churches?.is_external));
    case "filtered_church":
      if (options?.selectedChurchId && options.selectedChurchId !== "all") {
        return attendees.filter((a) => a.church_id === options.selectedChurchId);
      }
      return [...(options?.filteredAttendees ?? attendees)];
    case "all_attendees":
    default:
      return [...attendees];
  }
}

export function invertAttendeeSelection(
  visibleIds: readonly string[],
  currentSelected: Iterable<string>,
): Set<string> {
  const next = new Set(currentSelected);
  for (const id of visibleIds) {
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
  }
  return next;
}

export function inspectRecipientsPhones<T extends SmsAttendeeCandidate>(
  recipients: readonly T[],
): {
  total: number;
  validCount: number;
  invalidCount: number;
  validRecipients: Array<T & { phone_e164: string }>;
  invalidRecipients: Array<T & { error: string }>;
} {
  const validRecipients: Array<T & { phone_e164: string }> = [];
  const invalidRecipients: Array<T & { error: string }> = [];
  const seenE164 = new Set<string>();

  for (const attendee of recipients) {
    const normalized = normalizePhoneToE164(attendee.phone);
    if (!normalized.ok) {
      invalidRecipients.push({ ...attendee, error: normalized.error || "Invalid Phone" });
      continue;
    }
    if (seenE164.has(normalized.e164)) {
      continue;
    }
    seenE164.add(normalized.e164);
    validRecipients.push({ ...attendee, phone_e164: normalized.e164 });
  }

  return {
    total: recipients.length,
    validCount: validRecipients.length,
    invalidCount: invalidRecipients.length,
    validRecipients,
    invalidRecipients,
  };
}

export function chunkBroadcastItems<T>(items: readonly T[], batchSize = 15): T[][] {
  const size = Math.max(1, Math.min(50, Math.floor(batchSize)));
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

export function prepareSmsDeliveryReportRows(
  messages: readonly SmsMessageReportRow[],
): Array<Record<string, string>> {
  return messages.map((msg) => ({
    "Attendee Name": msg.attendee_name?.trim() || "Attendee",
    "Raw Phone": msg.phone_raw || "",
    "Normalized Phone": msg.phone_e164 || "",
    Status: msg.status || "pending",
    "Provider Message ID": msg.provider_message_id || "",
    "Error Reason": msg.error_message || "",
    "Sent At": msg.sent_at || "",
    Message: msg.rendered_message || "",
  }));
}
