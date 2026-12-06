import {
  EMAIL_THEME,
  escapeAlertHtml,
  resolveSiteAndLogoUrls,
  type RenderedEmailContent,
} from "./churchAlertEmail";
import { buildGoogleMapsPinUrl } from "./onlineAttendance";

export interface RenderOnlineConfirmationParams {
  fullName: string;
  email: string;
  accessCode: string;
  residentialAddress: string;
  socialPlatform: string;
  socialHandle: string;
  preferredStreamPlatform?: string;
  siteUrl?: string;
  logoUrl?: string;
}

export interface RenderOnlineAdminAlertParams {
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
  siteUrl?: string;
  logoUrl?: string;
}

export function renderOnlineRegistrationConfirmationEmail(
  params: RenderOnlineConfirmationParams,
): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(params.siteUrl, params.logoUrl);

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

              <!-- KSW Access Code Box -->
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

export function renderOnlineRegistrationAdminAlertEmail(
  params: RenderOnlineAdminAlertParams,
): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(params.siteUrl, params.logoUrl);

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
