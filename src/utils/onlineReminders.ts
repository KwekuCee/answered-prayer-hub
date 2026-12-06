import {
  EMAIL_THEME,
  escapeAlertHtml,
  resolveSiteAndLogoUrls,
  type RenderedEmailContent,
} from "./churchAlertEmail";

export const DEFAULT_PROGRAM_DATE_YMD = "2026-12-18";

export const REMINDER_MILESTONE_DAYS = [10, 8, 6, 4, 2, 1] as const;

export type ReminderMilestoneDays = (typeof REMINDER_MILESTONE_DAYS)[number];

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
  if (ymdMatch) {
    return ymdMatch[1];
  }
  if (raw) {
    const parsed = new Date(raw);
    if (!Number.isNaN(parsed.getTime())) {
      return getAccraDateString(parsed);
    }
  }
  return DEFAULT_PROGRAM_DATE_YMD;
}

function parseYmdUtcMidnightMs(ymd: string): number {
  const match = ymd.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return Number.NaN;
  const [, y, m, d] = match;
  return Date.UTC(Number(y), Number(m) - 1, Number(d));
}

export function getDaysUntilProgram(
  now: Date | string = new Date(),
  programDateYmd: string = DEFAULT_PROGRAM_DATE_YMD,
): number {
  const currentYmd = typeof now === "string" ? extractProgramDateYmd(now) : getAccraDateString(now);
  const currentMs = parseYmdUtcMidnightMs(currentYmd);
  const targetMs = parseYmdUtcMidnightMs(extractProgramDateYmd(programDateYmd));
  if (!Number.isFinite(currentMs) || !Number.isFinite(targetMs)) {
    return -1;
  }
  return Math.round((targetMs - currentMs) / 86_400_000);
}

export function getDueReminderMilestone(
  now: Date | string = new Date(),
  programDateYmd: string = DEFAULT_PROGRAM_DATE_YMD,
): ReminderMilestoneDays | null {
  const daysLeft = getDaysUntilProgram(now, programDateYmd);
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

export interface RenderOnlineCountdownReminderParams {
  fullName: string;
  accessCode: string;
  daysLeft: number;
  programDateYmd?: string;
  siteUrl?: string;
  logoUrl?: string;
}

export function renderOnlineCountdownReminderEmail(
  params: RenderOnlineCountdownReminderParams,
): RenderedEmailContent {
  const t = EMAIL_THEME;
  const e = escapeAlertHtml;
  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(params.siteUrl, params.logoUrl);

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

              <!-- KSW Access Code Box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 22px;background:${t.panel};border:2px solid ${t.gold};border-radius:14px;">
                <tr>
                  <td style="padding:22px 18px;text-align:center;">
                    <span style="display:block;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:${t.goldLight};margin-bottom:8px;font-weight:700;">Your Special Live Access Code</span>
                    <div style="font-family:monospace;font-size:34px;letter-spacing:0.18em;font-weight:800;color:${t.gold};margin:0;">${e(accessCode)}</div>
                  </td>
                </tr>
              </table>

              <!-- How to Watch Instructions -->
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
