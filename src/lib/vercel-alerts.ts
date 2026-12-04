import {
  renderAttendeeWelcomeEmail,
  type AlertAttendeeItem,
} from "@/utils/churchAlertEmail";

export interface DispatchChurchAlertPayload {
  churchId: string;
  churchName: string;
  inviterId: string | null;
  inviterName: string;
  attendees: AlertAttendeeItem[];
}

export async function dispatchVercelChurchAttendeeAlert(
  payload: DispatchChurchAlertPayload,
): Promise<{ ok: boolean }> {
  try {
    const response = await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get("content-type") ?? "";
    if (!response.ok || !contentType.includes("application/json")) {
      return { ok: false };
    }

    return { ok: true };
  } catch (err) {
    console.warn("Vercel church administrator alert skipped/failed:", err);
    return { ok: false };
  }
}

export async function dispatchVercelAttendeeWelcomeEmail(params: {
  email: string;
  fullName: string;
  churchName: string;
  inviterName: string;
}): Promise<void> {
  const cleanEmail = params.email.trim();
  if (!cleanEmail) return;

  try {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : undefined;
    const rendered = renderAttendeeWelcomeEmail({
      fullName: params.fullName,
      churchName: params.churchName,
      inviterName: params.inviterName,
      siteUrl: origin,
    });

    const response = await fetch("/api/send_prayer_mail", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        to: [cleanEmail],
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      }),
    });

    if (!response.ok) {
      console.warn("Welcome email endpoint returned status:", response.status);
    }
  } catch (err) {
    console.warn("Welcome email delivery skipped/failed:", err);
  }
}
