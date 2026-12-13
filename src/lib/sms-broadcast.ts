import { supabase } from "@/integrations/supabase/client";
import type { SmsMessageReportRow } from "@/utils/smsBroadcast";

export interface SmsBroadcastRecord {
  id: string;
  title: string;
  message_template: string;
  target_link: string;
  sender_id: string;
  provider: string;
  total_recipients: number;
  successful_count: number;
  failed_count: number;
  created_by: string | null;
  church_id: string | null;
  status: "draft" | "processing" | "completed" | "failed" | string;
  created_at: string;
  completed_at: string | null;
}

export interface MigrateToOnlineResultItem {
  attendeeId: string;
  fullName: string;
  phoneRaw: string;
  phoneE164: string;
  accessCode: string | null;
  onlineRegistrantId: string | null;
  alreadyExisted: boolean;
  removedFromMembers: boolean;
  smsSent: boolean;
  smsError: string | null;
  providerMessageId: string | null;
}

async function getAdminBearerToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  } catch {
    return null;
  }
}

export async function sendSmsTestMessage(payload: {
  phone: string;
  targetLink: string;
  messageTemplate: string;
  sampleName?: string;
  sampleChurch?: string;
  sampleCode?: string;
}): Promise<{
  ok: boolean;
  senderId?: string;
  provider?: string;
  phoneE164?: string;
  providerMessageId?: string | null;
  renderedMessage?: string;
  error?: string;
}> {
  const token = await getAdminBearerToken();
  if (!token) {
    return { ok: false, error: "Administrator session expired. Please sign in again." };
  }

  try {
    const res = await fetch("/api/sms_broadcast", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "test_send",
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      return {
        ok: false,
        error: data?.error || `Request failed with status ${res.status}`,
      };
    }
    return { ok: true, ...data };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error sending test SMS.",
    };
  }
}

export async function startSmsBroadcast(payload: {
  title: string;
  targetLink: string;
  messageTemplate: string;
  recipientIds: string[];
  churchId?: string | null;
}): Promise<{
  ok: boolean;
  broadcast?: SmsBroadcastRecord;
  messages?: SmsMessageReportRow[];
  error?: string;
}> {
  const token = await getAdminBearerToken();
  if (!token) {
    return { ok: false, error: "Administrator session expired. Please sign in again." };
  }

  try {
    const res = await fetch("/api/sms_broadcast", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "start_broadcast",
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        error: data?.error || `SMS broadcast failed with status ${res.status}`,
      };
    }
    return {
      ok: data?.ok !== false,
      broadcast: data?.broadcast,
      messages: data?.messages ?? [],
      error: data?.error,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Network error starting SMS broadcast.",
    };
  }
}

export async function migrateAttendeesToOnline(payload: {
  attendeeIds: string[];
  streamUrl?: string;
  removeFromMembers?: boolean;
  customMessage?: string;
}): Promise<{
  ok: boolean;
  senderId?: string;
  migratedCount?: number;
  smsSentCount?: number;
  smsFailedCount?: number;
  results: MigrateToOnlineResultItem[];
  error?: string;
}> {
  const token = await getAdminBearerToken();
  if (!token) {
    return {
      ok: false,
      results: [],
      error: "Administrator session expired. Please sign in again.",
    };
  }

  try {
    const res = await fetch("/api/sms_broadcast", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        action: "migrate_to_online",
        ...payload,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return {
        ok: false,
        results: [],
        error: data?.error || `Migration failed with status ${res.status}`,
      };
    }
    return {
      ok: data?.ok !== false,
      senderId: data?.senderId,
      migratedCount: data?.migratedCount ?? 0,
      smsSentCount: data?.smsSentCount ?? 0,
      smsFailedCount: data?.smsFailedCount ?? 0,
      results: data?.results ?? [],
      error: data?.error,
    };
  } catch (err) {
    return {
      ok: false,
      results: [],
      error: err instanceof Error ? err.message : "Network error migrating attendees online.",
    };
  }
}

export async function fetchSmsBroadcastHistory(): Promise<{
  ok: boolean;
  broadcasts: SmsBroadcastRecord[];
  error?: string;
}> {
  const token = await getAdminBearerToken();
  if (!token) {
    return { ok: false, broadcasts: [], error: "Session unavailable" };
  }

  try {
    const res = await fetch("/api/sms_broadcast", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, broadcasts: [], error: data?.error };
    }
    return { ok: true, broadcasts: data?.broadcasts ?? [] };
  } catch (err) {
    return {
      ok: false,
      broadcasts: [],
      error: err instanceof Error ? err.message : "Failed to fetch SMS broadcast history.",
    };
  }
}

export async function fetchSmsBroadcastStatus(broadcastId: string): Promise<{
  ok: boolean;
  broadcast?: SmsBroadcastRecord;
  messages: SmsMessageReportRow[];
  error?: string;
}> {
  const token = await getAdminBearerToken();
  if (!token) {
    return { ok: false, messages: [], error: "Session unavailable" };
  }

  try {
    const res = await fetch(
      `/api/sms_broadcast?broadcastId=${encodeURIComponent(broadcastId)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, messages: [], error: data?.error };
    }
    return {
      ok: true,
      broadcast: data?.broadcast,
      messages: data?.messages ?? [],
    };
  } catch (err) {
    return {
      ok: false,
      messages: [],
      error: err instanceof Error ? err.message : "Failed to fetch SMS broadcast status.",
    };
  }
}
