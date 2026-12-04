export const DEFAULT_PROGRAMS_EMAIL = "programs@kolebustandsinworship.online";
export const DEFAULT_FORWARD_EMAIL = "semefatetteh@gmail.com";
export const DEFAULT_SITE_URL = "https://korlebustandsinworship.org";
export const DEFAULT_EMAIL_LOGO_PATH = "/images/email-logo.webp";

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

export interface AlertAttendeeItem {
  fullName: string;
  phone: string;
}

export interface RenderAttendeeAlertParams {
  churchName: string;
  inviterName: string;
  attendees: AlertAttendeeItem[];
  adminName?: string;
  siteUrl?: string;
  logoUrl?: string;
}

export interface RenderedEmailContent {
  subject: string;
  html: string;
  text: string;
}

export interface AdminProfileRecord {
  user_id: string;
  email: string | null;
  full_name: string | null;
  church_id: string | null;
}

export interface UserRoleRecord {
  user_id: string;
  role: string;
}

export interface VerifiedChurchRecipient {
  userId: string;
  email: string;
  name: string;
  role: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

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

export function normalizeEmailAddress(raw: string): string {
  const trimmed = String(raw ?? "").trim();
  const bracketMatch = trimmed.match(/<([^<>]+)>/);
  return (bracketMatch ? bracketMatch[1] : trimmed).trim().toLowerCase();
}

export function isValidEmailAddress(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const normalized = normalizeEmailAddress(raw);
  return normalized.length <= 254 && EMAIL_REGEX.test(normalized);
}

export function expandForwardRecipients(
  recipients: readonly string[],
  programsEmail = DEFAULT_PROGRAMS_EMAIL,
  forwardEmail = DEFAULT_FORWARD_EMAIL,
): string[] {
  const cleanPrograms = normalizeEmailAddress(programsEmail);
  const cleanForward = normalizeEmailAddress(forwardEmail);
  const out: string[] = [];
  const seen = new Set<string>();

  for (const item of recipients) {
    const clean = String(item ?? "").trim();
    if (!clean) continue;
    const key = normalizeEmailAddress(clean);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }

  if (cleanPrograms && cleanForward && seen.has(cleanPrograms) && !seen.has(cleanForward)) {
    out.push(cleanForward);
  }

  return out;
}

export function resolveSiteAndLogoUrls(siteUrl?: string, explicitLogoUrl?: string): {
  siteUrl: string;
  logoUrl: string;
} {
  const cleanSite = (siteUrl || DEFAULT_SITE_URL).trim().replace(/\/$/, "");
  const cleanLogo = (explicitLogoUrl || `${cleanSite}${DEFAULT_EMAIL_LOGO_PATH}`).trim();
  return { siteUrl: cleanSite, logoUrl: cleanLogo };
}

export function filterVerifiedChurchAdminEmails(params: {
  churchId: string;
  profiles: AdminProfileRecord[];
  roles: UserRoleRecord[];
  churchPastorEmail?: string | null;
  churchPastorName?: string | null;
  includeSuperAdmins?: boolean;
}): VerifiedChurchRecipient[] {
  const {
    churchId,
    profiles,
    roles,
    churchPastorEmail,
    churchPastorName,
    includeSuperAdmins = true,
  } = params;

  const rolesByUser = new Map<string, string[]>();
  for (const row of roles) {
    if (!row?.user_id || !row?.role) continue;
    const list = rolesByUser.get(row.user_id) ?? [];
    list.push(row.role);
    rolesByUser.set(row.user_id, list);
  }

  const recipients: VerifiedChurchRecipient[] = [];
  const seenEmails = new Set<string>();

  for (const profile of profiles) {
    if (!profile?.user_id || !isValidEmailAddress(profile.email)) continue;
    const userRoles = rolesByUser.get(profile.user_id) ?? [];
    const isChurchAdminForChurch =
      profile.church_id === churchId && userRoles.includes("church_admin");
    const isSuperAdmin = includeSuperAdmins && userRoles.includes("super_admin");

    if (!isChurchAdminForChurch && !isSuperAdmin) continue;

    const normalized = normalizeEmailAddress(profile.email);
    if (seenEmails.has(normalized)) continue;
    seenEmails.add(normalized);

    recipients.push({
      userId: profile.user_id,
      email: normalized,
      name: profile.full_name?.trim() || "Administrator",
      role: isChurchAdminForChurch ? "church_admin" : "super_admin",
    });
  }

  if (isValidEmailAddress(churchPastorEmail)) {
    const pastorNormalized = normalizeEmailAddress(churchPastorEmail);
    if (!seenEmails.has(pastorNormalized)) {
      seenEmails.add(pastorNormalized);
      recipients.push({
        userId: `church-pastor:${churchId}`,
        email: pastorNormalized,
        name: churchPastorName?.trim() || "Church Pastor",
        role: "church_pastor",
      });
    }
  }

  return recipients;
}

export function renderAttendeeAlertEmail(params: RenderAttendeeAlertParams): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(params.siteUrl, params.logoUrl);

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

              <!-- Metadata Card: Church, Inviter & Count -->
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

              <!-- Attendee Details Table: Name & Contact -->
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

export function renderAttendeeWelcomeEmail(params: {
  fullName: string;
  churchName?: string;
  inviterName?: string;
  siteUrl?: string;
  logoUrl?: string;
}): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(params.siteUrl, params.logoUrl);
  const fullName = params.fullName.trim() || "Friend";
  const churchName = params.churchName?.trim() || "Korle Bu Stands in Worship";
  const inviterName = params.inviterName?.trim() || "Self-Invite";

  const subject = "Welcome to Korle Bu Stands in Worship 2026!";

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
            <td style="padding:32px 28px 20px;text-align:center;border-bottom:1px solid ${t.border};">
              <img src="${e(logoUrl)}" alt="Korle Bu Stands in Worship" width="132" style="display:block;margin:0 auto 14px;width:132px;max-width:100%;height:auto;border:0;" />
              <p style="margin:0;font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:${t.gold};font-weight:700;">Korle Bu Stands in Worship 2026</p>
            </td>
          </tr>
          <tr>
            <td style="padding:32px 28px;text-align:center;">
              <h1 style="margin:0 0 14px;font-family:${t.headingFont};font-size:28px;line-height:1.25;color:${t.gold};font-weight:700;">Welcome, ${e(fullName)}!</h1>
              <p style="margin:0 0 22px;font-size:15px;line-height:1.65;color:${t.text};">
                Your seat is reserved for Korle Bu Stands in Worship 2026 at Bukom Boxing Arena, Accra.
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 24px;background:${t.panel};border:1px solid ${t.border};border-radius:12px;text-align:left;">
                <tr>
                  <td style="padding:14px 18px;border-bottom:1px solid ${t.border};font-size:13px;color:${t.muted};">
                    Church: <strong style="color:${t.text};">${e(churchName)}</strong>
                  </td>
                </tr>
                <tr>
                  <td style="padding:14px 18px;font-size:13px;color:${t.muted};">
                    Invited By: <strong style="color:${t.text};">${e(inviterName)}</strong>
                  </td>
                </tr>
              </table>
              <a href="${e(siteUrl)}" style="display:inline-block;padding:13px 26px;border-radius:8px;background:${t.gold};font-size:14px;font-weight:700;color:${t.background};text-decoration:none;">Visit Event Portal</a>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `Welcome to Korle Bu Stands in Worship 2026, ${fullName}!\nChurch: ${churchName}\nInvited By: ${inviterName}\nVisit: ${siteUrl}`;

  return { subject, html, text };
}
