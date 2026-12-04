import type { IncomingMessage, ServerResponse } from "node:http";
import { expandForwardRecipients } from "../src/utils/churchAlertEmail";

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status: (code: number) => VercelResponse;
  json: (payload: unknown) => void;
}

interface MailRequestBody {
  to?: string | string[];
  subject?: string;
  html?: string;
  text?: string;
  from?: string;
  replyTo?: string | string[];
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

async function readJsonBody(req: VercelRequest): Promise<MailRequestBody> {
  if (req.body && typeof req.body === "object") {
    return req.body as MailRequestBody;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body) as MailRequestBody;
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
    return JSON.parse(raw) as MailRequestBody;
  } catch {
    return {};
  }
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

  const resendApiKey = process.env.RESEND_API_KEY?.trim();
  if (!resendApiKey) {
    sendJson(res, 200, {
      sent: false,
      reason: "RESEND_API_KEY not configured on server.",
    });
    return;
  }

  const body = await readJsonBody(req);
  const rawRecipients = Array.isArray(body.to)
    ? body.to
    : typeof body.to === "string"
      ? [body.to]
      : [];

  const to = expandForwardRecipients(
    rawRecipients.map((email) => String(email ?? "").trim()).filter(Boolean),
    process.env.PROGRAMS_EMAIL,
    process.env.PROGRAMS_FORWARD_EMAIL,
  );

  const subject = String(body.subject ?? "").replace(/[\r\n]+/g, " ").trim();
  const html = typeof body.html === "string" ? body.html : undefined;
  const text = typeof body.text === "string" ? body.text : undefined;

  if (to.length === 0 || !subject || (!html && !text)) {
    sendJson(res, 400, { error: "Recipient, subject, and message body are required." });
    return;
  }

  const configuredFrom =
    process.env.RESEND_FROM_EMAIL?.trim() ||
    "Korle Bu Stands in Worship <onboarding@resend.dev>";

  try {
    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: configuredFrom,
        to,
        subject,
        ...(html ? { html } : {}),
        ...(text ? { text } : {}),
        ...(body.replyTo ? { reply_to: body.replyTo } : {}),
      }),
    });

    const data = await resendRes.json().catch(() => ({}));
    if (!resendRes.ok) {
      sendJson(res, resendRes.status, { sent: false, error: data });
      return;
    }

    sendJson(res, 200, { sent: true, data });
  } catch (error) {
    sendJson(res, 502, {
      sent: false,
      error: error instanceof Error ? error.message : "Failed to dispatch email",
    });
  }
}
