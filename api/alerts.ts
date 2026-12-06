import {
  expandForwardRecipients,
  readJsonBody,
  renderAttendeeAlertEmail,
  resolveResendConfig,
  resolveSiteAndLogoUrls,
  resolveSupabaseServerEnv,
  resolveVerifiedChurchAdminRecipients,
  sendJson,
  sendViaResend,
  type AlertAttendeeItem,
  type VercelRequest,
  type VercelResponse,
} from "./_shared.js";

interface AlertsRequestBody extends Record<string, unknown> {
  churchId?: string;
  churchName?: string;
  inviterId?: string | null;
  inviterName?: string;
  attendees?: Array<{ fullName?: string; phone?: string }>;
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

  const body = await readJsonBody<AlertsRequestBody>(req);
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

  const { apiKey: resendApiKey, from: fromEmail, replyTo } = resolveResendConfig();
  if (!resendApiKey) {
    sendJson(res, 503, {
      sent: false,
      reason: "RESEND_API_KEY is not configured on the server.",
      error: "RESEND_API_KEY is not configured on the server.",
    });
    return;
  }

  const { supabaseUrl, serviceRoleKey, anonKey } = resolveSupabaseServerEnv();
  const { churchName: resolvedChurchName, recipients } =
    await resolveVerifiedChurchAdminRecipients({
      supabaseUrl,
      serviceRoleKey,
      anonKey,
      churchId,
      fallbackChurchName: String(body.churchName ?? "").trim(),
    });

  if (recipients.length === 0) {
    sendJson(res, 200, {
      sent: false,
      sentCount: 0,
      recipientsCount: 0,
      reason: "No registered church administrator emails found for this church.",
    });
    return;
  }

  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(req);
  let sentCount = 0;
  let failedCount = 0;
  const errors: string[] = [];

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
    const result = await sendViaResend({
      apiKey: resendApiKey,
      from: fromEmail,
      to: toList,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo,
    });

    if (result.ok) {
      sentCount += 1;
    } else {
      failedCount += 1;
      if (result.error) errors.push(result.error);
      console.error("Resend church admin alert failed:", result.error);
    }
  }

  const statusCode = sentCount > 0 ? 200 : 502;
  sendJson(res, statusCode, {
    sent: sentCount > 0,
    sentCount,
    failedCount,
    recipientsCount: recipients.length,
    churchName: resolvedChurchName,
    ...(errors.length > 0 ? { error: errors[0], errors } : {}),
  });
}
