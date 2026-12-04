import type { IncomingMessage, ServerResponse } from "node:http";
import {
  DEFAULT_SITE_URL,
  expandForwardRecipients,
  filterVerifiedChurchAdminEmails,
  renderAttendeeAlertEmail,
  type AdminProfileRecord,
  type AlertAttendeeItem,
  type UserRoleRecord,
} from "../src/utils/churchAlertEmail";

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
}

interface AlertsRequestBody {
  churchId?: string;
  churchName?: string;
  inviterId?: string | null;
  inviterName?: string;
  attendees?: Array<{ fullName?: string; phone?: string }>;
}

function sendJson(res: VercelResponse, statusCode: number, payload: unknown) {
  if (typeof res.status === "function" && typeof res.json === "function") {
    res.status(statusCode).json(payload);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(payload));
}

async function readJsonBody(req: VercelRequest): Promise<AlertsRequestBody> {
  if (req.body && typeof req.body === "object") {
    return req.body as AlertsRequestBody;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as AlertsRequestBody;
    } catch {
      return {};
    }
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw.trim()) return {};
  try {
    return JSON.parse(raw) as AlertsRequestBody;
  } catch {
    return {};
  }
}

async function fetchSupabaseJson<T>(
  supabaseUrl: string,
  apiKey: string,
  path: string,
): Promise<T | null> {
  const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/${path}`, {
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) return null;
  return (await res.json()) as T;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  const body = await readJsonBody(req);
  const churchId = String(body.churchId ?? "").trim();
  const inviterName = String(body.inviterName ?? "").trim() || "Self-Invite";
  const rawAttendees = Array.isArray(body.attendees) ? body.attendees : [];
  const attendees: AlertAttendeeItem[] = rawAttendees
    .map((item) => ({
      fullName: String(item?.fullName ?? "").trim(),
      phone: String(item?.phone ?? "").trim(),
    }))
    .filter((item) => item.fullName.length > 0 || item.phone.length > 0);

  if (!churchId || attendees.length === 0) {
    sendJson(res, 400, { error: "churchId and at least one attendee are required." });
    return;
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    sendJson(res, 200, {
      sent: false,
      reason: "RESEND_API_KEY not configured on server.",
    });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
  const queryKey = serviceRoleKey || anonKey;

  let resolvedChurchName = String(body.churchName ?? "").trim() || "Registered Church";
  let churchPastorEmail: string | null = null;
  let churchPastorName: string | null = null;
  let profiles: AdminProfileRecord[] = [];
  let roles: UserRoleRecord[] = [];

  if (supabaseUrl && queryKey) {
    const encodedChurchId = encodeURIComponent(churchId);
    const churches = await fetchSupabaseJson<
      Array<{ id: string; name?: string | null; pastor_email?: string | null; pastor_name?: string | null }>
    >(
      supabaseUrl,
      queryKey,
      `churches?id=eq.${encodedChurchId}&select=id,name,pastor_email,pastor_name&limit=1`,
    );

    if (churches && churches[0]) {
      if (churches[0].name?.trim()) {
        resolvedChurchName = churches[0].name.trim();
      }
      churchPastorEmail = churches[0].pastor_email ?? null;
      churchPastorName = churches[0].pastor_name ?? null;
    }

    if (serviceRoleKey) {
      const [fetchedProfiles, fetchedRoles] = await Promise.all([
        fetchSupabaseJson<AdminProfileRecord[]>(
          supabaseUrl,
          serviceRoleKey,
          "profiles?select=user_id,email,full_name,church_id",
        ),
        fetchSupabaseJson<UserRoleRecord[]>(
          supabaseUrl,
          serviceRoleKey,
          "user_roles?select=user_id,role&role=in.(church_admin,super_admin)",
        ),
      ]);

      profiles = fetchedProfiles ?? [];
      roles = fetchedRoles ?? [];
    }
  }

  const recipients = filterVerifiedChurchAdminEmails({
    churchId,
    profiles,
    roles,
    churchPastorEmail,
    churchPastorName,
    includeSuperAdmins: true,
  });

  if (recipients.length === 0) {
    sendJson(res, 200, {
      sent: false,
      recipientsCount: 0,
      reason: "No verified church administrator emails resolved for this church.",
    });
    return;
  }

  const fromEmail =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Korle Bu Stands in Worship <onboarding@resend.dev>";
  const originHeader = req.headers.origin || req.headers.host;
  const fallbackSite = originHeader
    ? originHeader.startsWith("http")
      ? originHeader
      : `https://${originHeader}`
    : DEFAULT_SITE_URL;
  const siteUrl = (process.env.APP_SITE_URL || fallbackSite).trim();
  const logoUrl = process.env.EMAIL_LOGO_URL?.trim();

  let sentCount = 0;
  let failedCount = 0;

  for (const recipient of recipients) {
    const rendered = renderAttendeeAlertEmail({
      churchName: resolvedChurchName,
      inviterName,
      attendees,
      adminName: recipient.name,
      siteUrl,
      logoUrl,
    });

    const toList = expandForwardRecipients([recipient.email]);

    try {
      const resendRes = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromEmail,
          to: toList,
          subject: rendered.subject,
          html: rendered.html,
          text: rendered.text,
        }),
      });

      if (resendRes.ok) {
        sentCount += 1;
      } else {
        failedCount += 1;
        console.error("Resend church admin alert failed:", await resendRes.text());
      }
    } catch (err) {
      failedCount += 1;
      console.error("Resend request error:", err);
    }
  }

  sendJson(res, 200, {
    sent: sentCount > 0,
    sentCount,
    failedCount,
    recipientsCount: recipients.length,
  });
}
