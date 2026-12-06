import type { IncomingMessage, ServerResponse } from "node:http";
import { DEFAULT_SITE_URL, isValidEmailAddress } from "../src/utils/churchAlertEmail";
import {
  ONLINE_ADMIN_ALERT_RECIPIENTS,
  isValidKswAccessCode,
  normalizeKswAccessCode,
} from "../src/utils/onlineAttendance";
import {
  renderOnlineRegistrationAdminAlertEmail,
  renderOnlineRegistrationConfirmationEmail,
} from "../src/utils/onlineAttendanceEmail";

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
}

interface OnlineAttendanceEmailBody {
  fullName?: string;
  email?: string;
  phone?: string;
  residentialAddress?: string;
  latitude?: number | null;
  longitude?: number | null;
  socialPlatform?: string;
  socialHandle?: string;
  preferredStreamPlatform?: string;
  prayerExpectation?: string | null;
  accessCode?: string;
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

async function readJsonBody(req: VercelRequest): Promise<OnlineAttendanceEmailBody> {
  if (req.body && typeof req.body === "object") {
    return req.body as OnlineAttendanceEmailBody;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as OnlineAttendanceEmailBody;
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
    return JSON.parse(raw) as OnlineAttendanceEmailBody;
  } catch {
    return {};
  }
}

async function dispatchResendEmail(params: {
  apiKey: string;
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${params.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: params.from,
      to: params.to,
      subject: params.subject,
      html: params.html,
      text: params.text,
    }),
  });
  if (!res.ok) {
    console.error("Resend online attendance email failed:", await res.text());
    return false;
  }
  return true;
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
  const fullName = String(body.fullName ?? "").trim();
  const email = String(body.email ?? "").trim().toLowerCase();
  const phone = String(body.phone ?? "").trim();
  const residentialAddress = String(body.residentialAddress ?? "").trim();
  const socialPlatform = String(body.socialPlatform ?? "").trim();
  const socialHandle = String(body.socialHandle ?? "").trim();
  const preferredStreamPlatform =
    String(body.preferredStreamPlatform ?? "").trim() || "Website";
  const prayerExpectation = body.prayerExpectation
    ? String(body.prayerExpectation).trim()
    : null;
  const accessCode = normalizeKswAccessCode(String(body.accessCode ?? ""));

  if (
    !fullName ||
    !isValidEmailAddress(email) ||
    !phone ||
    !residentialAddress ||
    !socialPlatform ||
    !socialHandle ||
    !isValidKswAccessCode(accessCode)
  ) {
    sendJson(res, 400, {
      error: "Valid online registration details and KSWXXXX access code are required.",
    });
    return;
  }

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    sendJson(res, 200, {
      sentToRegistrant: false,
      sentToAdmins: false,
      reason: "RESEND_API_KEY not configured on server.",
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

  const confirmationEmail = renderOnlineRegistrationConfirmationEmail({
    fullName,
    email,
    accessCode,
    residentialAddress,
    socialPlatform,
    socialHandle,
    preferredStreamPlatform,
    siteUrl,
    logoUrl,
  });

  const adminAlertEmail = renderOnlineRegistrationAdminAlertEmail({
    fullName,
    email,
    phone,
    residentialAddress,
    latitude: typeof body.latitude === "number" ? body.latitude : null,
    longitude: typeof body.longitude === "number" ? body.longitude : null,
    socialPlatform,
    socialHandle,
    preferredStreamPlatform,
    prayerExpectation,
    accessCode,
    siteUrl,
    logoUrl,
  });

  // Server-enforced recipients prevent arbitrary client email injection.
  const [sentToRegistrant, sentToAdmins] = await Promise.all([
    dispatchResendEmail({
      apiKey: resendApiKey,
      from: fromEmail,
      to: [email],
      subject: confirmationEmail.subject,
      html: confirmationEmail.html,
      text: confirmationEmail.text,
    }).catch((err) => {
      console.error("Registrant confirmation email error:", err);
      return false;
    }),
    dispatchResendEmail({
      apiKey: resendApiKey,
      from: fromEmail,
      to: [...ONLINE_ADMIN_ALERT_RECIPIENTS],
      subject: adminAlertEmail.subject,
      html: adminAlertEmail.html,
      text: adminAlertEmail.text,
    }).catch((err) => {
      console.error("Online attendance admin alert error:", err);
      return false;
    }),
  ]);

  sendJson(res, 200, {
    sentToRegistrant,
    sentToAdmins,
    adminRecipients: ONLINE_ADMIN_ALERT_RECIPIENTS,
  });
}
