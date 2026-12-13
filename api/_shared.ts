import type { IncomingMessage, ServerResponse } from "node:http";
import { Resend } from "resend";

export interface VercelRequest extends IncomingMessage {
  body?: unknown;
  query?: Record<string, string | string[] | undefined>;
}

export interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
}

export const ONLINE_ADMIN_ALERT_RECIPIENTS = [
  "essilfiem3@gmail.com",
  "semefatetteh@gmail.com",
] as const;

export const DEFAULT_PROGRAMS_EMAIL = "programs@kolebustandsinworship.online";
export const DEFAULT_FORWARD_EMAIL = "semefatetteh@gmail.com";
export const DEFAULT_SITE_URL = "https://korlebustandsinworship.org";
export const DEFAULT_EMAIL_LOGO_PATH = "/images/email-logo.webp";
export const DEFAULT_RESEND_FROM =
  "Korle Bu Stands in Worship <onboarding@resend.dev>";

export const DEFAULT_PROGRAM_DATE_YMD = "2026-12-18";
export const REMINDER_MILESTONE_DAYS = [10, 8, 6, 4, 2, 1] as const;
export type ReminderMilestoneDays = (typeof REMINDER_MILESTONE_DAYS)[number];

export const EMAIL_THEME = {
  background: "#000000",
  surface: "#0d121d",
  panel: "#141d2e",
  gold: "#d4af37",
  goldLight: "#e5c96e",
  text: "#f1efe9",
  muted: "#b5afa3",
  border: "#232d42",
  bodyFont: "'DM Sans', Arial, sans-serif",
  headingFont: "'Playfair Display', Georgia, serif",
} as const;

export interface RenderedEmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface AlertAttendeeItem {
  fullName: string;
  phone: string;
}

export interface VerifiedChurchRecipient {
  userId: string;
  email: string;
  name: string;
  role: string;
}

export function cleanEnvValue(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (
    (s.startsWith('"') && s.endsWith('"') && s.length >= 2) ||
    (s.startsWith("'") && s.endsWith("'") && s.length >= 2)
  ) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export function sendJson(res: VercelResponse, statusCode: number, payload: unknown) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(payload));
}

export async function readJsonBody<T extends Record<string, unknown>>(
  req: VercelRequest,
): Promise<T> {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body as T;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as T;
    } catch {
      return {} as T;
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      return JSON.parse(req.body.toString("utf8")) as T;
    } catch {
      return {} as T;
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return {} as T;
  }
}

export function escapeAlertHtml(value: unknown): string {
  const entities: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, (ch) => entities[ch] ?? ch);
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normalizeEmailAddress(raw: string): string {
  const trimmed = String(raw ?? "").trim();
  const bracketMatch = trimmed.match(/<([^<>]+)>/);
  return (bracketMatch ? bracketMatch[1] : trimmed).trim().toLowerCase();
}

export function isValidEmailAddress(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const normalized = normalizeEmailAddress(raw);
  return normalized.length > 0 && normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

export function normalizeKswAccessCode(raw: string): string {
  const compact = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "");
  if (!compact) return "";
  if (/^\d{4}$/.test(compact)) return `KSW${compact}`;
  return compact;
}

export function isValidKswAccessCode(raw: string): boolean {
  return /^KSW\d{4}$/.test(normalizeKswAccessCode(raw));
}

export function expandForwardRecipients(
  recipients: readonly string[],
  programsEmail = cleanEnvValue(process.env.PROGRAMS_EMAIL) || DEFAULT_PROGRAMS_EMAIL,
  forwardEmail = cleanEnvValue(process.env.PROGRAMS_FORWARD_EMAIL) || DEFAULT_FORWARD_EMAIL,
): string[] {
  const cleanPrograms = normalizeEmailAddress(programsEmail);
  const cleanForward = normalizeEmailAddress(forwardEmail);
  const out: string[] = [];
  const seen = new Set<string>();

  for (const item of recipients) {
    const clean = String(item ?? "").trim();
    if (!clean || !isValidEmailAddress(clean)) continue;
    const key = normalizeEmailAddress(clean);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }

  if (
    cleanPrograms &&
    cleanForward &&
    isValidEmailAddress(cleanForward) &&
    seen.has(cleanPrograms) &&
    !seen.has(cleanForward)
  ) {
    out.push(cleanForward);
  }

  return out;
}

export function resolveSiteAndLogoUrls(req?: VercelRequest): {
  siteUrl: string;
  logoUrl: string;
} {
  const originHeader = req?.headers?.origin || req?.headers?.host;
  const headerOrigin =
    typeof originHeader === "string" ? originHeader.trim() : "";
  const fallbackSite = headerOrigin
    ? headerOrigin.startsWith("http")
      ? headerOrigin
      : `https://${headerOrigin}`
    : DEFAULT_SITE_URL;
  const siteUrl = (cleanEnvValue(process.env.APP_SITE_URL) || fallbackSite).replace(/\/$/, "");
  const explicitLogo = cleanEnvValue(process.env.EMAIL_LOGO_URL);
  const logoUrl = explicitLogo || `${siteUrl}${DEFAULT_EMAIL_LOGO_PATH}`;
  return { siteUrl, logoUrl };
}

export function buildGoogleMapsPinUrl(
  lat?: number | null,
  lng?: number | null,
  fallbackAddress?: string | null,
): string | null {
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  }
  const cleanAddr = String(fallbackAddress ?? "").trim();
  if (!cleanAddr) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`;
}

export function resolveResendConfig(): {
  apiKey: string;
  from: string;
  replyTo?: string;
} {
  const apiKey = cleanEnvValue(process.env.RESEND_API_KEY);
  const configuredFrom = cleanEnvValue(process.env.RESEND_FROM_EMAIL);
  const from = configuredFrom || DEFAULT_RESEND_FROM;
  const programsEmail = cleanEnvValue(process.env.PROGRAMS_EMAIL) || DEFAULT_PROGRAMS_EMAIL;
  const replyTo = isValidEmailAddress(programsEmail) ? programsEmail : undefined;
  return { apiKey, from, replyTo };
}

export async function sendViaResend(params: {
  apiKey: string;
  from: string;
  to: string[];
  subject: string;
  html?: string;
  text?: string;
  replyTo?: string | string[];
  idempotencyKey?: string;
}): Promise<{ ok: boolean; id?: string; statusCode?: number; error?: string }> {
  const cleanSubject = String(params.subject ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, 200);
  const cleanTo = params.to.map((e) => String(e ?? "").trim()).filter((e) => isValidEmailAddress(e));

  if (!params.apiKey) {
    return { ok: false, statusCode: 503, error: "RESEND_API_KEY is not configured on the server." };
  }
  if (cleanTo.length === 0 || !cleanSubject || (!params.html && !params.text)) {
    return { ok: false, statusCode: 400, error: "Valid recipient, subject, and body are required." };
  }

  try {
    const resend = new Resend(params.apiKey);
    const payload = {
      from: params.from,
      to: cleanTo,
      subject: cleanSubject,
      ...(params.html ? { html: params.html } : {}),
      ...(params.text ? { text: params.text } : {}),
      ...(params.replyTo ? { replyTo: params.replyTo } : {}),
    };

    const result = await resend.emails.send(
      payload as Parameters<typeof resend.emails.send>[0],
      params.idempotencyKey ? { idempotencyKey: params.idempotencyKey } : undefined,
    );

    if (result.error) {
      return {
        ok: false,
        statusCode:
          typeof (result.error as { statusCode?: unknown }).statusCode === "number"
            ? (result.error as { statusCode: number }).statusCode
            : 502,
        error: result.error.message || "Resend API rejected the email request.",
      };
    }

    return { ok: true, id: result.data?.id };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      error: err instanceof Error ? err.message : "Failed to call Resend API.",
    };
  }
}

export function resolveSupabaseServerEnv(): {
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey: string;
} {
  const supabaseUrl = (
    cleanEnvValue(process.env.SUPABASE_URL) ||
    cleanEnvValue(process.env.VITE_SUPABASE_URL)
  ).replace(/\/$/, "");
  const serviceRoleKey = cleanEnvValue(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const anonKey =
    cleanEnvValue(process.env.SUPABASE_ANON_KEY) ||
    cleanEnvValue(process.env.VITE_SUPABASE_PUBLISHABLE_KEY);
  return { supabaseUrl, serviceRoleKey, anonKey };
}

export async function fetchSupabaseJson<T>(
  supabaseUrl: string,
  apiKey: string,
  restPath: string,
): Promise<{ ok: boolean; status: number; data: T | null }> {
  const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${restPath}`, {
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    return { ok: false, status: res.status, data: null };
  }
  return { ok: true, status: res.status, data: (await res.json()) as T };
}

export async function postSupabaseJson<T>(
  supabaseUrl: string,
  apiKey: string,
  restPath: string,
  body: unknown,
  prefer = "return=representation",
): Promise<{ ok: boolean; status: number; data: T | null; errorText?: string }> {
  const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${restPath}`, {
    method: "POST",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      Prefer: prefer,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, data: null, errorText: await res.text().catch(() => "") };
  }
  const text = await res.text();
  if (!text.trim()) {
    return { ok: true, status: res.status, data: null };
  }
  return { ok: true, status: res.status, data: JSON.parse(text) as T };
}

async function fetchAuthUserEmail(
  supabaseUrl: string,
  serviceRoleKey: string,
  userId: string,
): Promise<string | null> {
  try {
    const res = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/auth/v1/admin/users/${encodeURIComponent(userId)}`,
      {
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          Accept: "application/json",
        },
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { email?: string | null };
    return isValidEmailAddress(data?.email) ? normalizeEmailAddress(data.email) : null;
  } catch {
    return null;
  }
}

export async function resolveVerifiedChurchAdminRecipients(params: {
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey: string;
  churchId: string;
  fallbackChurchName?: string;
}): Promise<{
  churchName: string;
  recipients: VerifiedChurchRecipient[];
}> {
  const { supabaseUrl, serviceRoleKey, anonKey, churchId, fallbackChurchName } = params;
  const queryKey = serviceRoleKey || anonKey;
  let churchName = fallbackChurchName?.trim() || "Registered Church";
  let churchPastorEmail: string | null = null;
  let churchPastorName: string | null = null;

  const recipients: VerifiedChurchRecipient[] = [];
  const seenEmails = new Set<string>();

  if (!supabaseUrl || !queryKey) {
    return { churchName, recipients };
  }

  const encodedChurchId = encodeURIComponent(churchId);
  const churchRes = await fetchSupabaseJson<
    Array<{ id: string; name?: string | null; pastor_email?: string | null; pastor_name?: string | null }>
  >(
    supabaseUrl,
    queryKey,
    `churches?id=eq.${encodedChurchId}&select=id,name,pastor_email,pastor_name&limit=1`,
  );

  if (churchRes.ok && churchRes.data?.[0]) {
    const c = churchRes.data[0];
    if (c.name?.trim()) churchName = c.name.trim();
    churchPastorEmail = c.pastor_email ?? null;
    churchPastorName = c.pastor_name ?? null;
  }

  if (serviceRoleKey) {
    const [profilesRes, rolesRes] = await Promise.all([
      fetchSupabaseJson<
        Array<{ user_id: string; email: string | null; full_name: string | null; church_id: string | null }>
      >(
        supabaseUrl,
        serviceRoleKey,
        `profiles?church_id=eq.${encodedChurchId}&select=user_id,email,full_name,church_id`,
      ),
      fetchSupabaseJson<Array<{ user_id: string; role: string }>>(
        supabaseUrl,
        serviceRoleKey,
        "user_roles?role=eq.church_admin&select=user_id,role",
      ),
    ]);

    const churchAdminIds = new Set(
      (rolesRes.data ?? [])
        .filter((r) => r.role === "church_admin" && r.user_id)
        .map((r) => r.user_id),
    );

    for (const profile of profilesRes.data ?? []) {
      if (!profile?.user_id || profile.church_id !== churchId) continue;
      if (!churchAdminIds.has(profile.user_id)) continue;

      let emailCandidate = isValidEmailAddress(profile.email)
        ? normalizeEmailAddress(profile.email)
        : null;

      if (!emailCandidate) {
        emailCandidate = await fetchAuthUserEmail(supabaseUrl, serviceRoleKey, profile.user_id);
      }

      if (!emailCandidate || seenEmails.has(emailCandidate)) continue;
      seenEmails.add(emailCandidate);
      recipients.push({
        userId: profile.user_id,
        email: emailCandidate,
        name: profile.full_name?.trim() || "Church Administrator",
        role: "church_admin",
      });
    }
  }

  if (isValidEmailAddress(churchPastorEmail)) {
    const pastorEmail = normalizeEmailAddress(churchPastorEmail);
    if (!seenEmails.has(pastorEmail)) {
      seenEmails.add(pastorEmail);
      recipients.push({
        userId: `church-pastor:${churchId}`,
        email: pastorEmail,
        name: churchPastorName?.trim() || "Church Pastor",
        role: "church_pastor",
      });
    }
  }

  return { churchName, recipients };
}

export async function authorizeReminderRequest(params: {
  req: VercelRequest;
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey: string;
}): Promise<
  | { authorized: true; mode: "cron" | "super_admin"; userId?: string }
  | { authorized: false; status: number; error: string }
> {
  const { req, supabaseUrl, serviceRoleKey, anonKey } = params;
  const authHeader = String(req.headers.authorization ?? "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  const cronSecret = cleanEnvValue(process.env.CRON_SECRET);
  if (cronSecret && bearerToken && bearerToken === cronSecret) {
    return { authorized: true, mode: "cron" };
  }

  if (!bearerToken) {
    return { authorized: false, status: 401, error: "Authorization token required." };
  }

  const verifyKey = serviceRoleKey || anonKey;
  if (!supabaseUrl || !verifyKey) {
    return { authorized: false, status: 503, error: "Supabase auth verification is not configured." };
  }

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: verifyKey,
        Authorization: `Bearer ${bearerToken}`,
      },
    });
    if (!userRes.ok) {
      return { authorized: false, status: 401, error: "Invalid or expired session token." };
    }
    const userPayload = (await userRes.json()) as { id?: string };
    const userId = String(userPayload?.id ?? "").trim();
    if (!userId) {
      return { authorized: false, status: 401, error: "Invalid user identity." };
    }

    const roleKey = serviceRoleKey || bearerToken;
    const rolesRes = await fetch(
      `${supabaseUrl}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(userId)}&role=eq.super_admin&select=role`,
      {
        headers: {
          apikey: serviceRoleKey || anonKey,
          Authorization: `Bearer ${roleKey}`,
          Accept: "application/json",
        },
      },
    );
    if (!rolesRes.ok) {
      return { authorized: false, status: 403, error: "Unable to verify Super Admin role." };
    }
    const roleRows = (await rolesRes.json()) as Array<{ role?: string }>;
    if (!roleRows.some((r) => r.role === "super_admin")) {
      return { authorized: false, status: 403, error: "Super Admin privileges required." };
    }

    return { authorized: true, mode: "super_admin", userId };
  } catch {
    return { authorized: false, status: 401, error: "Authentication check failed." };
  }
}

export function renderAttendeeAlertEmail(params: {
  churchName: string;
  inviterName: string;
  attendees: AlertAttendeeItem[];
  adminName?: string;
  siteUrl: string;
  logoUrl: string;
}): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const siteUrl = params.siteUrl.replace(/\/$/, "");
  const logoUrl = params.logoUrl;

  const churchName = params.churchName.trim() || "Registered Church";
  const inviterName = params.inviterName.trim() || "Self-Invite";
  const adminGreetingName = params.adminName?.trim() || "Administrator";
  const isSelfInvite = inviterName.toLowerCase() === "self-invite";

  const cleanAttendees = params.attendees
    .map((a) => ({
      fullName: String(a.fullName ?? "").trim() || "Attendee",
      phone: String(a.phone ?? "").trim() || "—",
    }))
    .filter((a) => a.fullName || a.phone);

  const count = cleanAttendees.length || 1;
  const isBatch = count > 1;
  const primaryAttendee = cleanAttendees[0] ?? { fullName: "New Attendee", phone: "—" };

  const rawSubject = isBatch
    ? `${churchName}: ${count} new attendees registered${isSelfInvite ? " (Self-Invite)" : ` by ${inviterName}`}`
    : `${churchName}: New attendee registered (${primaryAttendee.fullName})`;
  const subject = rawSubject.replace(/[\r\n]+/g, " ").slice(0, 200);

  const kicker = isBatch ? "New Attendee List Submitted" : "New Attendee Registration";
  const heading = isBatch ? `${count} New Attendees Registered` : "A New Attendee Has Registered";
  const introText = isBatch
    ? `${count} attendees were registered under ${churchName}${isSelfInvite ? " via Self-Invite" : ` on behalf of ${inviterName}`}. Log in to your church portal to review every attendee record.`
    : `${primaryAttendee.fullName} has registered under ${churchName}${isSelfInvite ? " (Self-Invite)" : ` on behalf of ${inviterName}`}. Log in to your church portal to view full details.`;

  const previewLimit = 25;
  const previewRows = cleanAttendees.slice(0, previewLimit);
  const overflowCount = Math.max(0, cleanAttendees.length - previewLimit);

  const rowsHtml = previewRows
    .map(
      (item, index) => `
      <tr>
        <td style="padding:10px 12px;border-top:1px solid ${t.border};font-size:13px;color:${t.muted};width:36px;">${index + 1}</td>
        <td style="padding:10px 12px;border-top:1px solid ${t.border};font-size:14px;font-weight:600;color:${t.text};">${e(item.fullName)}</td>
        <td style="padding:10px 12px;border-top:1px solid ${t.border};font-size:13px;font-family:monospace;color:${t.goldLight};">${e(item.phone)}</td>
      </tr>`,
    )
    .join("");

  const overflowHtml =
    overflowCount > 0
      ? `<tr><td colspan="3" style="padding:10px 12px;border-top:1px solid ${t.border};font-size:12px;color:${t.muted};text-align:center;">+ ${e(overflowCount)} additional imported contacts recorded in your portal</td></tr>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${e(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${t.background};color:${t.text};font-family:${t.bodyFont};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${t.background};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:${t.surface};border:1px solid ${t.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:${t.gold};line-height:4px;font-size:4px;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:30px 28px 18px;text-align:center;border-bottom:1px solid ${t.border};">
              <img src="${e(logoUrl)}" alt="Korle Bu Stands in Worship" width="124" style="display:block;margin:0 auto 14px;width:124px;max-width:100%;height:auto;border:0;" />
              <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${t.gold};font-weight:700;">Korle Bu Stands in Worship 2026</p>
            </td>
          </tr>
          <tr>
            <td style="padding:30px 28px;">
              <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};font-weight:700;">${e(kicker)}</p>
              <h1 style="margin:0 0 16px;font-family:${t.headingFont};font-size:26px;line-height:1.25;color:${t.text};font-weight:700;">${e(heading)}</h1>
              <p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:${t.text};">Hello ${e(adminGreetingName)},</p>
              <p style="margin:0 0 20px;font-size:15px;line-height:1.65;color:${t.muted};">${e(introText)}</p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;background:${t.panel};border:1px solid ${t.border};border-radius:12px;">
                <tr>
                  <td style="padding:16px 18px;border-bottom:1px solid ${t.border};">
                    <span style="display:block;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:${t.goldLight};margin-bottom:4px;">Church Center</span>
                    <strong style="font-size:15px;color:${t.text};">${e(churchName)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:16px 18px;">
                    <span style="display:block;font-size:11px;letter-spacing:0.14em;text-transform:uppercase;color:${t.goldLight};margin-bottom:4px;">Inviter</span>
                    <strong style="font-size:15px;color:${t.text};">${e(inviterName)}</strong>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 26px;background:${t.panel};border:1px solid ${t.border};border-radius:12px;overflow:hidden;">
                <tr>
                  <th align="left" style="padding:11px 12px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${t.gold};background:${t.surface};">#</th>
                  <th align="left" style="padding:11px 12px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${t.gold};background:${t.surface};">Attendee Name</th>
                  <th align="left" style="padding:11px 12px;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:${t.gold};background:${t.surface};">Contact</th>
                </tr>
                ${rowsHtml}
                ${overflowHtml}
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="border-radius:8px;background:${t.gold};">
                    <a href="${e(siteUrl)}/church-admin" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:${t.background};text-decoration:none;letter-spacing:0.04em;">Open Church Admin Portal</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px 26px;border-top:1px solid ${t.border};font-size:12px;line-height:1.6;color:${t.muted};text-align:center;">
              Korle Bu Stands in Worship 2026 · Bukom Boxing Arena, Accra
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const attendeeLines = previewRows
    .map((item, idx) => `${idx + 1}. Name: ${item.fullName} | Contact: ${item.phone}`)
    .concat(overflowCount > 0 ? [`+ ${overflowCount} more contacts in portal`] : []);

  const text = [
    "Korle Bu Stands in Worship 2026",
    "",
    `Hello ${adminGreetingName},`,
    introText,
    "",
    `Church: ${churchName}`,
    `Inviter: ${inviterName}`,
    "",
    "Attendee Details:",
    ...attendeeLines,
    "",
    `View in Church Admin Portal: ${siteUrl}/church-admin`,
  ].join("\n");

  return { subject, html, text };
}

export function renderOnlineRegistrationConfirmationEmail(params: {
  fullName: string;
  email: string;
  accessCode: string;
  residentialAddress: string;
  socialPlatform: string;
  socialHandle: string;
  preferredStreamPlatform?: string;
  siteUrl: string;
  logoUrl: string;
}): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const siteUrl = params.siteUrl.replace(/\/$/, "");
  const logoUrl = params.logoUrl;

  const fullName = params.fullName.trim() || "Friend";
  const accessCode = params.accessCode.trim().toUpperCase();
  const preferredPlatform = params.preferredStreamPlatform?.trim() || "Website";
  const liveJoinUrl = `${siteUrl}/live?code=${encodeURIComponent(accessCode)}`;

  const subject = `Congratulations! Your KSW Live Access Code (${accessCode}) - Korle Bu Stands in Worship 2026`.slice(
    0,
    200,
  );

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${e(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${t.background};color:${t.text};font-family:${t.bodyFont};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${t.background};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:${t.surface};border:1px solid ${t.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:${t.gold};line-height:4px;font-size:4px;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:30px 28px 18px;text-align:center;border-bottom:1px solid ${t.border};">
              <img src="${e(logoUrl)}" alt="Korle Bu Stands in Worship" width="128" style="display:block;margin:0 auto 14px;width:128px;max-width:100%;height:auto;border:0;" />
              <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${t.gold};font-weight:700;">Korle Bu Stands in Worship 2026</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px;text-align:center;">
              <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};font-weight:700;">Online Attendance Confirmed</p>
              <h1 style="margin:0 0 14px;font-family:${t.headingFont};font-size:28px;line-height:1.25;color:${t.gold};font-weight:700;">Congratulations, ${e(fullName)}!</h1>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:${t.text};">
                Your registration to join <strong>Korle Bu Stands in Worship 2026</strong> online has been confirmed. Use your personal access code below to unlock the live broadcast and record your attendance.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:${t.panel};border:2px solid ${t.gold};border-radius:14px;">
                <tr>
                  <td style="padding:22px 18px;text-align:center;">
                    <span style="display:block;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};margin-bottom:8px;font-weight:700;">Your Live Stream Access Code</span>
                    <div style="font-family:monospace;font-size:34px;letter-spacing:0.18em;font-weight:800;color:${t.gold};margin:0;">${e(accessCode)}</div>
                    <p style="margin:10px 0 0;font-size:12px;color:${t.muted};">Enter this code on the Live Stream page to verify your name and mark your attendance.</p>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:${t.panel};border:1px solid ${t.border};border-radius:12px;text-align:left;">
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Streaming Preference: <strong style="color:${t.text};">${e(preferredPlatform)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Social Account: <strong style="color:${t.text};">${e(params.socialPlatform)} (${e(params.socialHandle)})</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;font-size:13px;color:${t.muted};">
                    Location: <strong style="color:${t.text};">${e(params.residentialAddress)}</strong>
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto;">
                <tr>
                  <td style="border-radius:8px;background:${t.gold};">
                    <a href="${e(liveJoinUrl)}" style="display:inline-block;padding:14px 28px;font-size:14px;font-weight:700;color:${t.background};text-decoration:none;letter-spacing:0.04em;">Join Live Service Now</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px 26px;border-top:1px solid ${t.border};font-size:12px;line-height:1.6;color:${t.muted};text-align:center;">
              Korle Bu Stands in Worship 2026 · Online Worship Sanctuary
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "Congratulations! Your Online Attendance for Korle Bu Stands in Worship 2026 is Confirmed.",
    "",
    `Participant: ${fullName}`,
    `Your Live Access Code: ${accessCode}`,
    `Social Account: ${params.socialPlatform} (${params.socialHandle})`,
    `Location: ${params.residentialAddress}`,
    "",
    `Join the Live Stream and check in with your code here: ${liveJoinUrl}`,
  ].join("\n");

  return { subject, html, text };
}

export function renderOnlineRegistrationAdminAlertEmail(params: {
  fullName: string;
  email: string;
  phone: string;
  residentialAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  socialPlatform: string;
  socialHandle: string;
  preferredStreamPlatform?: string;
  prayerExpectation?: string | null;
  accessCode: string;
  siteUrl: string;
  logoUrl: string;
}): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const siteUrl = params.siteUrl.replace(/\/$/, "");
  const logoUrl = params.logoUrl;

  const fullName = params.fullName.trim() || "Online Participant";
  const accessCode = params.accessCode.trim().toUpperCase();
  const preferredPlatform = params.preferredStreamPlatform?.trim() || "Website";
  const mapUrl = buildGoogleMapsPinUrl(
    params.latitude,
    params.longitude,
    params.residentialAddress,
  );

  const subject = `New Online Attendee Confirmed: ${fullName} (${accessCode})`
    .replace(/[\r\n]+/g, " ")
    .slice(0, 200);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${e(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${t.background};color:${t.text};font-family:${t.bodyFont};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${t.background};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:${t.surface};border:1px solid ${t.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:${t.gold};line-height:4px;font-size:4px;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:28px 28px 18px;text-align:center;border-bottom:1px solid ${t.border};">
              <img src="${e(logoUrl)}" alt="Korle Bu Stands in Worship" width="120" style="display:block;margin:0 auto 12px;width:120px;max-width:100%;height:auto;border:0;" />
              <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${t.gold};font-weight:700;">Online Attendance Alert</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};font-weight:700;">Auto-Confirmed Online Registration</p>
              <h1 style="margin:0 0 14px;font-family:${t.headingFont};font-size:24px;line-height:1.25;color:${t.text};font-weight:700;">${e(fullName)} Registered Online</h1>
              <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:${t.muted};">
                A new online participant has registered and been automatically marked <strong style="color:${t.goldLight};">Confirmed</strong> with live access code <strong style="color:${t.gold};font-family:monospace;">${e(accessCode)}</strong>.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:${t.panel};border:1px solid ${t.border};border-radius:12px;overflow:hidden;">
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Full Name: <strong style="color:${t.text};">${e(fullName)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Access Code: <strong style="color:${t.gold};font-family:monospace;">${e(accessCode)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Email: <strong style="color:${t.text};">${e(params.email)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Contact Phone: <strong style="color:${t.goldLight};font-family:monospace;">${e(params.phone)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Social Media: <strong style="color:${t.text};">${e(params.socialPlatform)} — ${e(params.socialHandle)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Preferred Stream Platform: <strong style="color:${t.text};">${e(preferredPlatform)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;${params.prayerExpectation ? `border-bottom:1px solid ${t.border};` : ""}font-size:13px;color:${t.muted};">
                    Residential Address: <strong style="color:${t.text};">${e(params.residentialAddress)}</strong>
                    ${
                      mapUrl
                        ? `<div style="margin-top:6px;"><a href="${e(mapUrl)}" style="color:${t.gold};font-size:12px;text-decoration:underline;">Open Pinned Map Coordinates &rarr;</a></div>`
                        : ""
                    }
                  </td>
                </tr>
                ${
                  params.prayerExpectation
                    ? `<tr><td style="padding:12px 16px;font-size:13px;color:${t.muted};">Prayer / Note: <strong style="color:${t.text};">${e(params.prayerExpectation)}</strong></td></tr>`
                    : ""
                }
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="border-radius:8px;background:${t.gold};">
                    <a href="${e(siteUrl)}/super-admin" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:700;color:${t.background};text-decoration:none;letter-spacing:0.04em;">View Online Attendance Tab</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid ${t.border};font-size:12px;color:${t.muted};text-align:center;">
              Korle Bu Stands in Worship 2026 · Super Admin Notifications
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    "New Online Attendance Registration (Confirmed)",
    "",
    `Full Name: ${fullName}`,
    `Access Code: ${accessCode}`,
    `Email: ${params.email}`,
    `Contact: ${params.phone}`,
    `Social Media: ${params.socialPlatform} (${params.socialHandle})`,
    `Preferred Platform: ${preferredPlatform}`,
    `Residential Address: ${params.residentialAddress}`,
    mapUrl ? `Map Pin: ${mapUrl}` : "",
    params.prayerExpectation ? `Prayer/Note: ${params.prayerExpectation}` : "",
    "",
    `Super Admin Dashboard: ${siteUrl}/super-admin`,
  ]
    .filter(Boolean)
    .join("\n");

  return { subject, html, text };
}

export function isReminderMilestoneDays(value: unknown): value is ReminderMilestoneDays {
  const num = Number(value);
  return Number.isInteger(num) && (REMINDER_MILESTONE_DAYS as readonly number[]).includes(num);
}

export function getAccraDateString(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Accra",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

export function extractProgramDateYmd(startDate?: string | null): string {
  const raw = String(startDate ?? "").trim();
  const ymdMatch = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  if (ymdMatch) return ymdMatch[1];
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) return getAccraDateString(parsed);
  }
  return DEFAULT_PROGRAM_DATE_YMD;
}

function parseYmdUtcMidnightMs(ymd: string): number {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return Number.NaN;
  const [, y, m, d] = match;
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

export function getDueReminderMilestone(
  now: Date = new Date(),
  programDateYmd: string = DEFAULT_PROGRAM_DATE_YMD,
): ReminderMilestoneDays | null {
  const currentMs = parseYmdUtcMidnightMs(getAccraDateString(now));
  const targetMs = parseYmdUtcMidnightMs(extractProgramDateYmd(programDateYmd));
  if (!Number.isFinite(currentMs) || !Number.isFinite(targetMs)) return null;
  const daysLeft = Math.round((targetMs - currentMs) / 86_400_000);
  return isReminderMilestoneDays(daysLeft) ? daysLeft : null;
}

export function formatProgramDateLabel(programDateYmd: string = DEFAULT_PROGRAM_DATE_YMD): string {
  const targetMs = parseYmdUtcMidnightMs(extractProgramDateYmd(programDateYmd));
  if (!Number.isFinite(targetMs)) return "December 18, 2026";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: "UTC",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date(targetMs));
}

export function renderOnlineCountdownReminderEmail(params: {
  fullName: string;
  accessCode: string;
  daysLeft: number;
  programDateYmd?: string;
  siteUrl: string;
  logoUrl: string;
}): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const siteUrl = params.siteUrl.replace(/\/$/, "");
  const logoUrl = params.logoUrl;

  const fullName = params.fullName.trim() || "Friend";
  const accessCode = params.accessCode.trim().toUpperCase();
  const daysLeft = Math.max(1, Math.round(params.daysLeft));
  const dayUnit = daysLeft === 1 ? "Day" : "Days";
  const programDateLabel = formatProgramDateLabel(params.programDateYmd);
  const liveJoinUrl = `${siteUrl}/live?code=${encodeURIComponent(accessCode)}`;

  const subject = `${daysLeft} ${dayUnit} Left! Your KSW Live Code (${accessCode}) - Korle Bu Stands in Worship 2026`
    .replace(/[\r\n]+/g, " ")
    .slice(0, 200);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${e(subject)}</title>
</head>
<body style="margin:0;padding:0;background:${t.background};color:${t.text};font-family:${t.bodyFont};">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${t.background};padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:${t.surface};border:1px solid ${t.border};border-radius:16px;overflow:hidden;">
          <tr>
            <td style="height:4px;background:${t.gold};line-height:4px;font-size:4px;">&nbsp;</td>
          </tr>
          <tr>
            <td style="padding:30px 28px 18px;text-align:center;border-bottom:1px solid ${t.border};">
              <img src="${e(logoUrl)}" alt="Korle Bu Stands in Worship" width="128" style="display:block;margin:0 auto 14px;width:128px;max-width:100%;height:auto;border:0;" />
              <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${t.gold};font-weight:700;">Korle Bu Stands in Worship 2026</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px;text-align:center;">
              <p style="margin:0 0 8px;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};font-weight:700;">Program Countdown Reminder</p>
              <h1 style="margin:0 0 12px;font-family:${t.headingFont};font-size:30px;line-height:1.2;color:${t.gold};font-weight:700;">
                ${e(daysLeft)} ${e(dayUnit)} Until We Stand in Worship!
              </h1>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:${t.text};">
                Hello <strong>${e(fullName)}</strong>, there ${daysLeft === 1 ? "is" : "are"} only <strong style="color:${t.goldLight};">${e(daysLeft)} ${e(dayUnit.toLowerCase())}</strong> remaining before <strong>Korle Bu Stands in Worship 2026</strong> begins on <strong>${e(programDateLabel)}</strong>.
              </p>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;background:${t.panel};border:2px solid ${t.gold};border-radius:14px;">
                <tr>
                  <td style="padding:22px 18px;text-align:center;">
                    <span style="display:block;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};margin-bottom:8px;font-weight:700;">Your Special Live Access Code</span>
                    <div style="font-family:monospace;font-size:34px;letter-spacing:0.18em;font-weight:800;color:${t.gold};margin:0;">${e(accessCode)}</div>
                  </td>
                </tr>
              </table>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:${t.panel};border:1px solid ${t.border};border-radius:12px;text-align:left;">
                <tr>
                  <td style="padding:14px 16px;border-bottom:1px solid ${t.border};font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:${t.gold};font-weight:700;">
                    How to Access the Live Broadcast
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.text};">
                    1. Visit the <strong style="color:${t.goldLight};">Live Stream Page</strong> (<span style="color:${t.muted};">${e(siteUrl)}/live</span>) when the program begins.
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.text};">
                    2. Enter your special code <strong style="color:${t.gold};font-family:monospace;">${e(accessCode)}</strong> into the Live Broadcast Check-In dialog.
                  </td>
                </tr>
                <tr>
                  <td style="padding:12px 16px;font-size:13px;color:${t.text};">
                    3. Click <strong style="color:${t.goldLight};">Verify Code &amp; Watch Live</strong> to unlock the stream and automatically record your attendance.
                  </td>
                </tr>
              </table>

              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 auto;">
                <tr>
                  <td style="border-radius:8px;background:${t.gold};">
                    <a href="${e(liveJoinUrl)}" style="display:inline-block;padding:14px 28px;font-size:14px;font-weight:700;color:${t.background};text-decoration:none;letter-spacing:0.04em;">Verify Code &amp; Watch Live</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 28px 26px;border-top:1px solid ${t.border};font-size:12px;line-height:1.6;color:${t.muted};text-align:center;">
              Korle Bu Stands in Worship 2026 · Bukom Boxing Arena, Accra &amp; Online Worldwide
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Korle Bu Stands in Worship 2026 - ${daysLeft} ${dayUnit} Left!`,
    "",
    `Hello ${fullName},`,
    `There ${daysLeft === 1 ? "is" : "are"} only ${daysLeft} ${dayUnit.toLowerCase()} remaining until Korle Bu Stands in Worship 2026 begins on ${programDateLabel}.`,
    "",
    `Your Special Live Access Code: ${accessCode}`,
    "",
    "How to Watch Live:",
    `1. Visit ${siteUrl}/live when the service begins.`,
    `2. Enter your special code (${accessCode}) in the Live Broadcast Check-In dialog.`,
    "3. Select 'Verify Code & Watch Live' to unlock the broadcast and record your attendance.",
    "",
    `Direct Watch Link: ${liveJoinUrl}`,
  ].join("\n");

  return { subject, html, text };
}

export async function patchSupabaseJson<T>(
  supabaseUrl: string,
  apiKey: string,
  restPath: string,
  body: unknown,
  prefer = "return=representation",
): Promise<{ ok: boolean; status: number; data: T | null; errorText?: string }> {
  const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${restPath}`, {
    method: "PATCH",
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      Prefer: prefer,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    return { ok: false, status: res.status, data: null, errorText: await res.text().catch(() => "") };
  }
  const text = await res.text();
  if (!text.trim()) {
    return { ok: true, status: res.status, data: null };
  }
  return { ok: true, status: res.status, data: JSON.parse(text) as T };
}

export async function authorizeSmsAdminRequest(params: {
  req: VercelRequest;
  supabaseUrl: string;
  serviceRoleKey: string;
  anonKey: string;
}): Promise<
  | {
      authorized: true;
      userId: string;
      role: "super_admin" | "church_admin";
      churchId: string | null;
      bearerToken: string;
    }
  | { authorized: false; status: number; error: string }
> {
  const { req, supabaseUrl, serviceRoleKey, anonKey } = params;
  const authHeader = String(req.headers.authorization ?? "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";

  if (!bearerToken) {
    return { authorized: false, status: 401, error: "Authorization token required." };
  }

  const verifyKey = serviceRoleKey || anonKey;
  if (!supabaseUrl || !verifyKey) {
    return { authorized: false, status: 503, error: "Supabase auth verification is not configured." };
  }

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: {
        apikey: verifyKey,
        Authorization: `Bearer ${bearerToken}`,
      },
    });
    if (!userRes.ok) {
      return { authorized: false, status: 401, error: "Invalid or expired session token." };
    }
    const userPayload = (await userRes.json()) as { id?: string };
    const userId = String(userPayload?.id ?? "").trim();
    if (!userId) {
      return { authorized: false, status: 401, error: "Invalid user identity." };
    }

    const queryKey = serviceRoleKey || bearerToken;
    const rolesRes = await fetch(
      `${supabaseUrl}/rest/v1/user_roles?user_id=eq.${encodeURIComponent(userId)}&select=role`,
      {
        headers: {
          apikey: serviceRoleKey || anonKey,
          Authorization: `Bearer ${queryKey}`,
          Accept: "application/json",
        },
      },
    );
    if (!rolesRes.ok) {
      return { authorized: false, status: 403, error: "Unable to verify administrator role." };
    }
    const roleRows = (await rolesRes.json()) as Array<{ role?: string }>;
    const roles = new Set(roleRows.map((r) => String(r.role ?? "")));

    if (roles.has("super_admin")) {
      return { authorized: true, userId, role: "super_admin", churchId: null, bearerToken };
    }

    if (roles.has("church_admin")) {
      const profRes = await fetch(
        `${supabaseUrl}/rest/v1/profiles?user_id=eq.${encodeURIComponent(userId)}&select=church_id&limit=1`,
        {
          headers: {
            apikey: serviceRoleKey || anonKey,
            Authorization: `Bearer ${queryKey}`,
            Accept: "application/json",
          },
        },
      );
      const profRows = profRes.ok
        ? ((await profRes.json()) as Array<{ church_id?: string | null }>)
        : [];
      const churchId = profRows?.[0]?.church_id ? String(profRows[0].church_id) : null;
      if (!churchId) {
        return {
          authorized: false,
          status: 403,
          error: "Your church administrator account is not linked to a church yet.",
        };
      }
      return { authorized: true, userId, role: "church_admin", churchId, bearerToken };
    }

    return { authorized: false, status: 403, error: "Administrator privileges required." };
  } catch {
    return { authorized: false, status: 401, error: "Authentication verification failed." };
  }
}

export function normalizeServerPhoneToE164(rawInput: unknown): {
  ok: boolean;
  raw: string;
  e164: string;
  error?: string;
} {
  const raw = String(rawInput ?? "").trim();
  if (!raw) return { ok: false, raw, e164: "", error: "Invalid Phone" };

  const stripped = raw.replace(/[^\d+]/g, "");
  if (!stripped) return { ok: false, raw, e164: "", error: "Invalid Phone" };

  const hasPlus = stripped.startsWith("+");
  const digitsOnly = stripped.replace(/\+/g, "");
  if (!/^\d+$/.test(digitsOnly)) {
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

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

  if (!hasPlus && /^0[1-9]\d{8}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+233${digitsOnly.slice(1)}` };
  }

  if (/^2330[1-9]\d{8}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+233${digitsOnly.slice(4)}` };
  }

  if (digitsOnly.startsWith("233")) {
    if (/^233[1-9]\d{8}$/.test(digitsOnly)) {
      return { ok: true, raw, e164: `+${digitsOnly}` };
    }
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  if (hasPlus) {
    if (/^[1-9]\d{7,14}$/.test(digitsOnly)) {
      return { ok: true, raw, e164: `+${digitsOnly}` };
    }
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  if (/^[1-9]\d{10,14}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+${digitsOnly}` };
  }

  return { ok: false, raw, e164: "", error: "Invalid Phone" };
}

export function formatServerBmsRecipient(e164: string): string {
  const clean = String(e164 ?? "").trim();
  if (/^\+233[1-9]\d{8}$/.test(clean)) {
    return `0${clean.slice(4)}`;
  }
  return clean.replace(/^\+/, "");
}

export function validateServerHttpUrl(rawUrl: unknown): {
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
      return { ok: false, url: "", error: "Target link must use https:// or http://." };
    }
    return { ok: true, url: parsed.toString() };
  } catch {
    return { ok: false, url: "", error: "Invalid target URL." };
  }
}

export function renderServerSmsTemplate(
  template: string,
  variables: { name?: string; link?: string; code?: string; church?: string },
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

export function generateServerKswCode(): string {
  const num = Math.floor(Math.random() * 10000);
  return `KSW${String(num).padStart(4, "0")}`;
}

export const DEFAULT_BMS_SENDER_ID = "KSW2026";
export const DEFAULT_BMS_SMS_API_URL = "https://api.mnotify.com/api/sms/quick";

export function resolveBmsSmsConfig():
  | {
      ok: true;
      apiKey: string;
      senderId: string;
      apiUrl: string;
    }
  | {
      ok: false;
      error: string;
      missingEnvVars: string[];
    } {
  const apiKey = cleanEnvValue(process.env.BMS_SMS_API_KEY);
  const senderId = (cleanEnvValue(process.env.BMS_SMS_SENDER_ID) || DEFAULT_BMS_SENDER_ID).slice(0, 11);
  const rawUrl = cleanEnvValue(process.env.BMS_SMS_API_URL) || DEFAULT_BMS_SMS_API_URL;

  if (!apiKey) {
    return {
      ok: false,
      error: "BMS SMS API key is not configured on the server. Set BMS_SMS_API_KEY in Vercel.",
      missingEnvVars: ["BMS_SMS_API_KEY"],
    };
  }

  return {
    ok: true,
    apiKey,
    senderId,
    apiUrl: rawUrl,
  };
}

export async function dispatchSingleBmsSmsMessage(params: {
  config: Extract<ReturnType<typeof resolveBmsSmsConfig>, { ok: true }>;
  toE164: string;
  message: string;
}): Promise<{
  ok: boolean;
  statusCode: number;
  providerMessageId?: string;
  error?: string;
}> {
  const { config, toE164, message } = params;
  const recipient = formatServerBmsRecipient(toE164);

  let endpoint: URL;
  try {
    endpoint = new URL(config.apiUrl);
    if (!endpoint.searchParams.has("key")) {
      endpoint.searchParams.set("key", config.apiKey);
    }
  } catch {
    return {
      ok: false,
      statusCode: 500,
      error: "Invalid BMS_SMS_API_URL configuration.",
    };
  }

  try {
    const response = await fetch(endpoint.toString(), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        recipient: [recipient],
        sender: config.senderId,
        message,
        is_schedule: false,
      }),
      signal: AbortSignal.timeout(15_000),
    });

    const payload = (await response.json().catch(() => ({}))) as {
      status?: string;
      code?: string | number;
      message?: string;
      error?: string;
      summary?: {
        _id?: string;
        campaign_id?: string;
      };
    };

    const payloadStatus = String(payload?.status ?? "").toLowerCase();
    const isRejected =
      !response.ok ||
      payloadStatus === "error" ||
      payloadStatus === "failed" ||
      Boolean(payload?.error);

    if (isRejected) {
      return {
        ok: false,
        statusCode: response.ok ? 400 : response.status,
        error:
          payload?.message ||
          payload?.error ||
          `BMS SMS error HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      statusCode: response.status,
      providerMessageId:
        payload?.summary?._id ||
        payload?.summary?.campaign_id ||
        (payload?.code ? String(payload.code) : "bms-sent"),
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      error: err instanceof Error ? err.message : "Failed to reach BMS SMS API.",
    };
  }
}

