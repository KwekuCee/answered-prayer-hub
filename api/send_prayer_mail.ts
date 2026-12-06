import {
  expandForwardRecipients,
  readJsonBody,
  resolveResendConfig,
  sendJson,
  sendViaResend,
  type VercelRequest,
  type VercelResponse,
} from "./_shared.js";

interface MailRequestBody extends Record<string, unknown> {
  to?: string | string[];
  subject?: string;
  html?: string;
  text?: string;
  replyTo?: string | string[];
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

  const { apiKey: resendApiKey, from: fromEmail, replyTo: defaultReplyTo } =
    resolveResendConfig();
  if (!resendApiKey) {
    sendJson(res, 503, {
      sent: false,
      reason: "RESEND_API_KEY is not configured on the server.",
      error: "RESEND_API_KEY is not configured on the server.",
    });
    return;
  }

  const body = await readJsonBody<MailRequestBody>(req);
  const rawRecipients = Array.isArray(body.to)
    ? body.to
    : typeof body.to === "string"
      ? [body.to]
      : [];

  const to = expandForwardRecipients(
    rawRecipients.map((email) => String(email ?? "").trim()).filter(Boolean),
  );

  const subject = String(body.subject ?? "").replace(/[\r\n]+/g, " ").trim();
  const html = typeof body.html === "string" ? body.html : undefined;
  const text = typeof body.text === "string" ? body.text : undefined;

  if (to.length === 0 || !subject || (!html && !text)) {
    sendJson(res, 400, { error: "Recipient, subject, and message body are required." });
    return;
  }

  const result = await sendViaResend({
    apiKey: resendApiKey,
    from: fromEmail,
    to,
    subject,
    html,
    text,
    replyTo: body.replyTo ?? defaultReplyTo,
  });

  if (!result.ok) {
    sendJson(res, result.statusCode ?? 502, {
      sent: false,
      error: result.error || "Failed to dispatch email",
    });
    return;
  }

  sendJson(res, 200, { sent: true, id: result.id });
}
