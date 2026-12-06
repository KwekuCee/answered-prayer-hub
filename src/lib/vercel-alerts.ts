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

export interface DispatchChurchAlertResult {
  ok: boolean;
  sent?: boolean;
  sentCount?: number;
  recipientsCount?: number;
  error?: string;
  reason?: string;
}

export interface DispatchOnlineAttendanceEmailPayload {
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
}

export interface DispatchOnlineAttendanceEmailResult {
  sentToRegistrant: boolean;
  sentToAdmins: boolean;
  registrantEmailId?: string;
  adminEmailId?: string;
  registrantError?: string;
  adminError?: string;
  error?: string;
  reason?: string;
}

export async function dispatchVercelChurchAttendeeAlert(
  payload: DispatchChurchAlertPayload,
): Promise<DispatchChurchAlertResult> {
  try {
    const response = await fetch("/api/alerts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get("content-type") ?? "";
    const json = contentType.includes("application/json")
      ? ((await response.json().catch(() => ({}))) as Partial<DispatchChurchAlertResult>)
      : {};

    if (!response.ok) {
      return {
        ok: false,
        sent: false,
        error: json.error || json.reason || `Alert endpoint returned status ${response.status}.`,
        reason: json.reason,
      };
    }

    return {
      ok: Boolean(json.sent ?? true),
      sent: json.sent,
      sentCount: json.sentCount,
      recipientsCount: json.recipientsCount,
      error: json.error,
      reason: json.reason,
    };
  } catch (err) {
    console.warn("Vercel church administrator alert skipped/failed:", err);
    return {
      ok: false,
      sent: false,
      error: err instanceof Error ? err.message : "Network error dispatching church alert.",
    };
  }
}

export async function dispatchVercelAttendeeWelcomeEmail(params: {
  email: string;
  fullName: string;
  churchName: string;
  inviterName: string;
}): Promise<{ ok: boolean; error?: string }> {
  const cleanEmail = params.email.trim();
  if (!cleanEmail) return { ok: false };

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

    const data = (await response.json().catch(() => ({}))) as {
      sent?: boolean;
      error?: string;
    };

    if (!response.ok || data.sent === false) {
      console.warn("Welcome email endpoint error:", data.error || response.status);
      return { ok: false, error: data.error };
    }

    return { ok: true };
  } catch (err) {
    console.warn("Welcome email delivery skipped/failed:", err);
    return { ok: false };
  }
}

export async function dispatchOnlineAttendanceEmails(
  payload: DispatchOnlineAttendanceEmailPayload,
): Promise<DispatchOnlineAttendanceEmailResult> {
  try {
    const response = await fetch("/api/online_attendance", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as Partial<DispatchOnlineAttendanceEmailResult>;
    return {
      sentToRegistrant: Boolean(data.sentToRegistrant),
      sentToAdmins: Boolean(data.sentToAdmins),
      registrantEmailId: data.registrantEmailId,
      adminEmailId: data.adminEmailId,
      registrantError: data.registrantError,
      adminError: data.adminError,
      error:
        data.error ||
        (!response.ok ? `Email service responded with status ${response.status}.` : undefined),
      reason: data.reason,
    };
  } catch (err) {
    return {
      sentToRegistrant: false,
      sentToAdmins: false,
      error: err instanceof Error ? err.message : "Could not reach email service.",
    };
  }
}

export async function triggerOnlineCountdownReminders(params: {
  accessToken: string;
  milestoneDays: number;
  programDate?: string;
}): Promise<{
  ok: boolean;
  sentCount?: number;
  skippedAlreadySent?: number;
  failedCount?: number;
  programDateYmd?: string;
  error?: string;
}> {
  const response = await fetch("/api/online_reminders", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.accessToken}`,
    },
    body: JSON.stringify({
      milestoneDays: params.milestoneDays,
      ...(params.programDate ? { programDate: params.programDate } : {}),
    }),
  });

  const data = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    sentCount?: number;
    skippedAlreadySent?: number;
    failedCount?: number;
    programDateYmd?: string;
    error?: string;
    errors?: string[];
  };

  if (!response.ok) {
    return {
      ok: false,
      error: data.error || data.errors?.[0] || `Request failed (${response.status})`,
    };
  }

  return {
    ok: Boolean(data.ok ?? true),
    sentCount: data.sentCount ?? 0,
    skippedAlreadySent: data.skippedAlreadySent ?? 0,
    failedCount: data.failedCount ?? 0,
    programDateYmd: data.programDateYmd,
    error: data.errors?.[0],
  };
}
