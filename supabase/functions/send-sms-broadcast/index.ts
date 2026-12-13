import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_SENDER_ID = "KSW2026";
const DEFAULT_API_URL = "https://api.mnotify.com/api/sms/quick";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizePhoneToE164(rawInput: unknown): {
  ok: boolean;
  raw: string;
  e164: string;
  error?: string;
} {
  const raw = String(rawInput ?? "").trim();
  if (!raw) return { ok: false, raw, e164: "", error: "Invalid Phone" };

  const stripped = raw.replace(/[^\d+]/g, "");
  if (!stripped) return { ok: false, raw, e164: "", error: "Invalid Phone" };

  const hasPlus = stripped.startsWith("+");
  const digitsOnly = stripped.replace(/\+/g, "");
  if (!/^\d+$/.test(digitsOnly)) return { ok: false, raw, e164: "", error: "Invalid Phone" };

  if (!hasPlus && digitsOnly.startsWith("00") && digitsOnly.length >= 10 && digitsOnly.length <= 17) {
    const intl = digitsOnly.slice(2);
    if (intl.startsWith("2330") && intl.length === 13) return { ok: true, raw, e164: `+233${intl.slice(4)}` };
    if (intl.startsWith("233") && intl.length !== 12) return { ok: false, raw, e164: "", error: "Invalid Phone" };
    if (!intl.startsWith("0") && intl.length >= 8 && intl.length <= 15) return { ok: true, raw, e164: `+${intl}` };
    return { ok: false, raw, e164: "", error: "Invalid Phone" };
  }

  if (!hasPlus && /^0[1-9]\d{8}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+233${digitsOnly.slice(1)}` };
  }
  if (/^2330[1-9]\d{8}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+233${digitsOnly.slice(4)}` };
  }
  if (digitsOnly.startsWith("233")) {
    return /^233[1-9]\d{8}$/.test(digitsOnly)
      ? { ok: true, raw, e164: `+${digitsOnly}` }
      : { ok: false, raw, e164: "", error: "Invalid Phone" };
  }
  if (hasPlus && /^[1-9]\d{7,14}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+${digitsOnly}` };
  }
  if (/^[1-9]\d{10,14}$/.test(digitsOnly)) {
    return { ok: true, raw, e164: `+${digitsOnly}` };
  }
  return { ok: false, raw, e164: "", error: "Invalid Phone" };
}

function formatBmsRecipient(e164: string): string {
  const clean = String(e164 ?? "").trim();
  if (/^\+233[1-9]\d{8}$/.test(clean)) {
    return `0${clean.slice(4)}`;
  }
  return clean.replace(/^\+/, "");
}

function renderTemplate(
  template: string,
  vars: { name: string; link: string; code: string; church: string },
): string {
  return template
    .replace(/\{\{\s*name\s*\}\}/gi, vars.name || "Friend")
    .replace(/\{\{\s*link\s*\}\}/gi, vars.link || "")
    .replace(/\{\{\s*code\s*\}\}/gi, vars.code || "KSW-LIVE")
    .replace(/\{\{\s*church\s*\}\}/gi, vars.church || "Korle Bu Stands in Worship");
}

function validateHttpUrl(rawUrl: unknown): string | null {
  try {
    const parsed = new URL(String(rawUrl ?? "").trim());
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

async function sendBmsSms(params: {
  apiKey: string;
  senderId: string;
  apiUrl: string;
  toE164: string;
  message: string;
}): Promise<{ ok: boolean; statusCode: number; providerMessageId?: string; error?: string }> {
  const { apiKey, senderId, apiUrl, toE164, message } = params;
  const endpoint = new URL(apiUrl);
  if (!endpoint.searchParams.has("key")) {
    endpoint.searchParams.set("key", apiKey);
  }

  const res = await fetch(endpoint.toString(), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      recipient: [formatBmsRecipient(toE164)],
      sender: senderId,
      message,
      is_schedule: false,
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const payload = await res.json().catch(() => ({}));
  const statusStr = String(payload?.status ?? "").toLowerCase();
  if (!res.ok || statusStr === "error" || statusStr === "failed" || payload?.error) {
    return {
      ok: false,
      statusCode: res.ok ? 400 : res.status,
      error: payload?.message || payload?.error || `BMS SMS HTTP ${res.status}`,
    };
  }
  return {
    ok: true,
    statusCode: res.status,
    providerMessageId: payload?.summary?._id || payload?.summary?.campaign_id || String(payload?.code || "bms-sent"),
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) {
    return json({ error: "Supabase service configuration missing" }, 503);
  }

  const authHeader = req.headers.get("authorization") ?? "";
  const token = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return json({ error: "Authorization token required" }, 401);

  const userClient = createClient(supabaseUrl, anonKey || serviceKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: userData, error: userErr } = await userClient.auth.getUser(token);
  if (userErr || !userData?.user) return json({ error: "Unauthorized" }, 401);

  const db = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: roles } = await db
    .from("user_roles")
    .select("role")
    .eq("user_id", userData.user.id);
  const roleSet = new Set((roles ?? []).map((r: { role: string }) => r.role));
  const isSuperAdmin = roleSet.has("super_admin");
  const isChurchAdmin = roleSet.has("church_admin");
  if (!isSuperAdmin && !isChurchAdmin) {
    return json({ error: "Administrator privileges required" }, 403);
  }

  let scopedChurchId: string | null = null;
  if (!isSuperAdmin && isChurchAdmin) {
    const { data: profile } = await db
      .from("profiles")
      .select("church_id")
      .eq("user_id", userData.user.id)
      .maybeSingle();
    scopedChurchId = profile?.church_id ?? null;
    if (!scopedChurchId) {
      return json({ error: "No linked church profile found" }, 403);
    }
  }

  const apiKey = Deno.env.get("BMS_SMS_API_KEY")?.trim() ?? "";
  const senderId = (Deno.env.get("BMS_SMS_SENDER_ID")?.trim() || DEFAULT_SENDER_ID).slice(0, 11);
  const apiUrl = Deno.env.get("BMS_SMS_API_URL")?.trim() || DEFAULT_API_URL;
  if (!apiKey) {
    return json({ error: "BMS_SMS_API_KEY secret is not configured." }, 503);
  }

  const body = await req.json().catch(() => ({}));
  const action = String(body?.action ?? "start_broadcast");

  if (action === "test_send") {
    const phone = normalizePhoneToE164(body?.phone);
    const link = validateHttpUrl(body?.targetLink);
    const template = String(body?.messageTemplate ?? "").trim();
    if (!phone.ok || !link || !template) {
      return json({ error: "Valid phone number, target link, and SMS template are required." }, 400);
    }

    const vars = {
      name: String(body?.sampleName ?? "Test Admin"),
      link,
      code: String(body?.sampleCode ?? "KSW1234"),
      church: String(body?.sampleChurch ?? "Korle Bu Central"),
    };
    const rendered = renderTemplate(template, vars);
    const result = await sendBmsSms({ apiKey, senderId, apiUrl, toE164: phone.e164, message: rendered });
    if (!result.ok) return json({ ok: false, error: result.error }, 502);
    return json({ ok: true, senderId, phoneE164: phone.e164, providerMessageId: result.providerMessageId });
  }

  const title = String(body?.title ?? "").trim().slice(0, 200);
  const link = validateHttpUrl(body?.targetLink);
  const template = String(body?.messageTemplate ?? "").trim();
  const recipientIds: string[] = Array.isArray(body?.recipientIds)
    ? Array.from(new Set(body.recipientIds.map((x: unknown) => String(x ?? "")).filter((id: string) => UUID_REGEX.test(id))))
    : [];

  if (!title || !link || !template || recipientIds.length === 0) {
    return json({ error: "Title, valid targetLink, template, and recipients are required." }, 400);
  }

  let membersQuery = db
    .from("members")
    .select("id, full_name, phone, email, church_id, churches(name)")
    .in("id", recipientIds);
  if (scopedChurchId) {
    membersQuery = membersQuery.eq("church_id", scopedChurchId);
  }
  const { data: members, error: membersErr } = await membersQuery;
  if (membersErr || !members?.length) {
    return json({ error: "No authorized attendees found for this broadcast." }, 400);
  }

  const { data: onlineRows } = await db.from("online_registrants").select("email, phone, access_code");
  const codeByEmail = new Map<string, string>();
  const codeByPhone = new Map<string, string>();
  for (const r of onlineRows ?? []) {
    if (!r.access_code) continue;
    if (r.email) codeByEmail.set(r.email.trim().toLowerCase(), r.access_code);
    const p = normalizePhoneToE164(r.phone);
    if (p.ok) codeByPhone.set(p.e164, r.access_code);
  }

  const { data: broadcast, error: bErr } = await db
    .from("sms_broadcasts")
    .insert({
      title,
      message_template: template,
      target_link: link,
      sender_id: senderId,
      provider: "bms_sms",
      total_recipients: members.length,
      created_by: userData.user.id,
      church_id: scopedChurchId ?? (typeof body?.churchId === "string" && UUID_REGEX.test(body.churchId) ? body.churchId : null),
      status: "processing",
    })
    .select()
    .single();

  if (bErr || !broadcast) {
    return json({ error: bErr?.message || "Failed to create SMS broadcast" }, 500);
  }

  const seenE164 = new Set<string>();
  const payloads: Array<Record<string, unknown>> = [];

  for (const m of members as Array<{ id: string; full_name: string; phone: string | null; email: string | null; churches?: { name?: string | null } | null }>) {
    const p = normalizePhoneToE164(m.phone);
    const churchName = m.churches?.name || "Korle Bu Stands in Worship";
    const code =
      (m.email ? codeByEmail.get(m.email.trim().toLowerCase()) : undefined) ||
      (p.ok ? codeByPhone.get(p.e164) : undefined) ||
      `KSW-${m.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase()}`;
    const rendered = renderTemplate(template, {
      name: m.full_name || "Friend",
      link,
      code,
      church: churchName,
    });

    if (!p.ok) {
      payloads.push({
        broadcast_id: broadcast.id,
        attendee_id: m.id,
        attendee_name: m.full_name,
        phone_raw: p.raw || "—",
        phone_e164: "",
        rendered_message: rendered,
        status: "failed",
        error_message: "Invalid Phone",
      });
      continue;
    }
    if (seenE164.has(p.e164)) {
      payloads.push({
        broadcast_id: broadcast.id,
        attendee_id: m.id,
        attendee_name: m.full_name,
        phone_raw: p.raw,
        phone_e164: p.e164,
        rendered_message: rendered,
        status: "failed",
        error_message: "Duplicate phone in batch",
      });
      continue;
    }
    seenE164.add(p.e164);
    payloads.push({
      broadcast_id: broadcast.id,
      attendee_id: m.id,
      attendee_name: m.full_name,
      phone_raw: p.raw,
      phone_e164: p.e164,
      rendered_message: rendered,
      status: "pending",
    });
  }

  const { data: insertedMessages } = await db.from("sms_messages").insert(payloads).select();
  const msgRows = (insertedMessages ?? []) as Array<{ id: string; phone_e164: string; rendered_message: string; status: string }>;

  const processDispatch = async () => {
    let sent = 0;
    let failed = msgRows.filter((m) => m.status === "failed").length;
    const pending = msgRows.filter((m) => m.status === "pending");

    for (let i = 0; i < pending.length; i += 15) {
      const chunk = pending.slice(i, i + 15);
      for (const msg of chunk) {
        const { data: current } = await db
          .from("sms_messages")
          .select("status")
          .eq("id", msg.id)
          .maybeSingle();
        if (current?.status === "sent" || current?.status === "delivered") continue;

        const r = await sendBmsSms({
          apiKey,
          senderId,
          apiUrl,
          toE164: msg.phone_e164,
          message: msg.rendered_message,
        });
        if (r.ok) {
          sent += 1;
          await db
            .from("sms_messages")
            .update({ status: "sent", provider_message_id: r.providerMessageId ?? null, sent_at: new Date().toISOString() })
            .eq("id", msg.id);
        } else {
          failed += 1;
          await db
            .from("sms_messages")
            .update({ status: "failed", error_message: r.error || "Delivery failed" })
            .eq("id", msg.id);
        }
      }
      await db.from("sms_broadcasts").update({ successful_count: sent, failed_count: failed }).eq("id", broadcast.id);
      if (i + 15 < pending.length) await new Promise((r) => setTimeout(r, 300));
    }

    await db
      .from("sms_broadcasts")
      .update({
        successful_count: sent,
        failed_count: failed,
        status: sent === 0 && failed > 0 ? "failed" : "completed",
        completed_at: new Date().toISOString(),
      })
      .eq("id", broadcast.id);
  };

  if (typeof (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime?.waitUntil === "function") {
    (globalThis as { EdgeRuntime: { waitUntil: (p: Promise<unknown>) => void } }).EdgeRuntime.waitUntil(processDispatch());
  } else {
    await processDispatch();
  }

  return json({ ok: true, broadcast, messages: msgRows });
});
