import {
  ONLINE_ADMIN_ALERT_RECIPIENTS,
  isValidEmailAddress,
  isValidKswAccessCode,
  normalizeKswAccessCode,
  readJsonBody,
  renderOnlineRegistrationAdminAlertEmail,
  renderOnlineRegistrationConfirmationEmail,
  resolveResendConfig,
  resolveSiteAndLogoUrls,
  sendJson,
  sendViaResend,
  type VercelRequest,
  type VercelResponse,
} from "./_shared.js";

interface OnlineAttendanceEmailBody extends Record<string, unknown> {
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

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  const body = await readJsonBody<OnlineAttendanceEmailBody>(req);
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
      sentToRegistrant: false,
      sentToAdmins: false,
      error: "Valid online registration details and KSWXXXX access code are required.",
    });
    return;
  }

  const { apiKey: resendApiKey, from: fromEmail, replyTo } = resolveResendConfig();
  if (!resendApiKey) {
    sendJson(res, 503, {
      sentToRegistrant: false,
      sentToAdmins: false,
      reason: "RESEND_API_KEY is not configured on the server.",
      error: "RESEND_API_KEY is not configured on the server.",
    });
    return;
  }

  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(req);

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
  const [registrantResult, adminResult] = await Promise.all([
    sendViaResend({
      apiKey: resendApiKey,
      from: fromEmail,
      to: [email],
      subject: confirmationEmail.subject,
      html: confirmationEmail.html,
      text: confirmationEmail.text,
      replyTo,
      idempotencyKey: `ksw-online-reg:${accessCode}:${email}`,
    }),
    sendViaResend({
      apiKey: resendApiKey,
      from: fromEmail,
      to: [...ONLINE_ADMIN_ALERT_RECIPIENTS],
      subject: adminAlertEmail.subject,
      html: adminAlertEmail.html,
      text: adminAlertEmail.text,
      replyTo,
      idempotencyKey: `ksw-online-admin:${accessCode}`,
    }),
  ]);

  if (!registrantResult.ok) {
    console.error("Resend registrant confirmation email error:", registrantResult.error);
  }
  if (!adminResult.ok) {
    console.error("Resend online admin alert error:", adminResult.error);
  }

  const statusCode = registrantResult.ok || adminResult.ok ? 200 : 502;

  sendJson(res, statusCode, {
    sentToRegistrant: registrantResult.ok,
    sentToAdmins: adminResult.ok,
    registrantEmailId: registrantResult.id,
    adminEmailId: adminResult.id,
    adminRecipients: ONLINE_ADMIN_ALERT_RECIPIENTS,
    ...(registrantResult.error ? { registrantError: registrantResult.error } : {}),
    ...(adminResult.error ? { adminError: adminResult.error } : {}),
    ...(statusCode !== 200
      ? {
          reason: registrantResult.error || adminResult.error || "Resend failed to send email.",
          error: registrantResult.error || adminResult.error || "Resend failed to send email.",
        }
      : {}),
  });
}
