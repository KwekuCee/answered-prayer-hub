import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";
import { renderChurchAlert } from "../_shared/church-alerts.ts";
import {
  DEFAULT_FORWARD_TO_EMAIL,
  DEFAULT_PROGRAMS_EMAIL,
  expandProgramForwardRecipients,
} from "../_shared/email-forwarding.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const escapeHtml = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function drainPendingChurchAlertsFallback(
  adminClient: ReturnType<typeof createClient>,
  resendKey: string,
  sender: string,
): Promise<{ sent: number; skipped: number; deferred: number }> {
  if (!resendKey || !sender || sender.includes("@resend.dev")) {
    return { sent: 0, skipped: 0, deferred: 0 };
  }
  const siteUrl = (Deno.env.get("APP_SITE_URL") ?? "https://korlebustandsinworship.org").replace(/\/$/, "");
  const logoUrl = Deno.env.get("EMAIL_LOGO_URL") ?? `${siteUrl}/images/email-logo.webp`;

  const { data: jobs, error: claimError } = await adminClient.rpc("claim_church_email_alerts");
  if (claimError || !Array.isArray(jobs) || jobs.length === 0) {
    return { sent: 0, skipped: 0, deferred: 0 };
  }

  let sent = 0;
  let skipped = 0;
  let deferred = 0;

  for (const job of jobs) {
    const finish = async (values: Record<string, unknown>) => {
      await adminClient
        .from("church_email_alerts")
        .update({ ...values, locked_until: null, claim_token: null })
        .eq("id", job.id)
        .eq("claim_token", job.claim_token);
    };

    try {
      const { data: current, error: recipientError } = await adminClient.rpc("church_alert_recipient_is_current", {
        alert_id: job.id,
      });
      if (recipientError) throw recipientError;
      if (!current) {
        await finish({ status: "skipped", last_error: "Recipient no longer administers this church or email changed" });
        skipped++;
        continue;
      }

      const payload = (job.payload && typeof job.payload === "object" ? job.payload : {}) as Record<string, unknown>;
      const email = renderChurchAlert(
        {
          kind: job.kind,
          churchName: String(payload.churchName ?? "Church"),
          adminName: String(payload.adminName ?? "Administrator"),
          inviterName: typeof payload.inviterName === "string" ? payload.inviterName : undefined,
          attendeeName: typeof payload.attendeeName === "string" ? payload.attendeeName : undefined,
          reportDate: typeof payload.reportDate === "string" ? payload.reportDate : undefined,
          attendeeCount: typeof payload.attendeeCount === "number" ? payload.attendeeCount : undefined,
        },
        siteUrl,
        logoUrl,
      );

      const programsEmail = Deno.env.get("PROGRAMS_EMAIL") || DEFAULT_PROGRAMS_EMAIL;
      const forwardToEmail = Deno.env.get("PROGRAMS_FORWARD_EMAIL") || DEFAULT_FORWARD_TO_EMAIL;
      const toRecipients = expandProgramForwardRecipients([job.recipient_email], programsEmail, forwardToEmail);

      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
          "Idempotency-Key": String(job.event_key),
        },
        body: JSON.stringify({ from: sender, to: toRecipients, reply_to: [programsEmail], ...email }),
        signal: AbortSignal.timeout(12_000),
      });

      if (!res.ok) {
        const detail = await res.text().catch(() => "");
        const retryable = res.status === 429 || res.status >= 500;
        await finish({
          status: retryable && Number(job.attempts) < 5 ? "pending" : "failed",
          last_error: `[${res.status}]: ${detail}`.slice(0, 2000),
          available_at: new Date(Date.now() + 60_000 * Math.pow(2, Number(job.attempts) || 1)).toISOString(),
        });
        deferred++;
        continue;
      }

      const result = await res.json();
      await finish({ status: "sent", provider_id: result?.id, sent_at: new Date().toISOString(), last_error: null });
      sent++;
    } catch (err) {
      await finish({
        status: Number(job.attempts) < 5 ? "pending" : "failed",
        last_error: (err instanceof Error ? err.message : "Processing failed").slice(0, 2000),
        available_at: new Date(Date.now() + 60_000 * Math.pow(2, Number(job.attempts) || 1)).toISOString(),
      });
      deferred++;
    }
  }

  return { sent, skipped, deferred };
}

async function wakeChurchEmailAlertsDrain(
  supabaseUrl: string,
  serviceKey: string,
  adminClient: ReturnType<typeof createClient>,
  resendKey: string,
  sender: string,
): Promise<{ triggered: boolean; status?: number; fallback?: { sent: number; skipped: number; deferred: number } }> {
  try {
    const res = await fetch(`${supabaseUrl.replace(/\/$/, "")}/functions/v1/church-email-alerts`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ action: "drain" }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      console.warn(`church-email-alerts drain returned [${res.status}]: ${detail.slice(0, 300)}`);
      const fallback = await drainPendingChurchAlertsFallback(adminClient, resendKey, sender);
      return { triggered: false, status: res.status, fallback };
    }
    return { triggered: true, status: res.status };
  } catch (err) {
    console.warn("Failed waking church-email-alerts drain:", err instanceof Error ? err.message : "Unknown error");
    const fallback = await drainPendingChurchAlertsFallback(adminClient, resendKey, sender);
    return { triggered: false, fallback };
  }
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    if (!SUPABASE_URL) throw new Error("SUPABASE_URL is not configured");

    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!SUPABASE_SERVICE_ROLE_KEY) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured");

    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") || "";
    const RESEND_FROM_EMAIL = Deno.env.get("RESEND_FROM_EMAIL") || "";

    const body = await req.json().catch(() => ({}));
    const singleMemberId = typeof body?.memberId === "string" && UUID_REGEX.test(body.memberId) ? body.memberId : undefined;
    const rawMemberIds = Array.isArray(body?.memberIds) ? body.memberIds : [];
    const batchMemberIds = Array.from(
      new Set(
        rawMemberIds.filter((id: unknown): id is string => typeof id === "string" && UUID_REGEX.test(id)),
      ),
    );
    const inviterId = typeof body?.inviterId === "string" && UUID_REGEX.test(body.inviterId) ? body.inviterId : undefined;

    if (!singleMemberId && batchMemberIds.length === 0 && !inviterId) {
      return jsonResponse({ error: "memberId, memberIds, or inviterId is required" }, 400);
    }

    const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    // Case 1: Newly registered inviter -> wake immediate church administrator email alerts outbox
    if (inviterId && !singleMemberId && batchMemberIds.length === 0) {
      const { data: inviterRow, error: inviterLookupErr } = await adminClient
        .from("inviters")
        .select("id, created_at")
        .eq("id", inviterId)
        .single();

      if (inviterLookupErr || !inviterRow) {
        return jsonResponse({ error: "Inviter not found" }, 404);
      }

      const ageMs = Date.now() - new Date(inviterRow.created_at).getTime();
      if (ageMs > 10 * 60 * 1000) {
        return jsonResponse({ success: true, skipped: true });
      }

      const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, adminClient, RESEND_API_KEY, RESEND_FROM_EMAIL);
      return jsonResponse({ success: true, churchAlertDrain });
    }

    // Case 2: Single or batch member registration (chunked lookups for unlimited batches)
    const targetIds = batchMemberIds.length > 0 ? batchMemberIds : [singleMemberId!];
    const memberRows: Array<{
      id: string;
      full_name: string;
      inviter_id: string | null;
      created_at: string;
      inviter_notified_at: string | null;
    }> = [];
    for (let i = 0; i < targetIds.length; i += 100) {
      const idChunk = targetIds.slice(i, i + 100);
      const { data: chunkRows, error: chunkError } = await adminClient
        .from("members")
        .select("id, full_name, inviter_id, created_at, inviter_notified_at")
        .in("id", idChunk);

      if (chunkError) {
        return jsonResponse({ error: "Member record lookup failed" }, 500);
      }
      if (chunkRows?.length) {
        memberRows.push(...chunkRows);
      }
    }

    if (memberRows.length === 0) {
      return jsonResponse({ error: "Member record not found" }, 404);
    }

    const nowMs = Date.now();
    const freshUnnotified = memberRows.filter(
      (m) => !m.inviter_notified_at && nowMs - new Date(m.created_at).getTime() <= 10 * 60 * 1000,
    );

    if (freshUnnotified.length === 0) {
      const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, adminClient, RESEND_API_KEY, RESEND_FROM_EMAIL);
      return jsonResponse({ success: true, skipped: true, churchAlertDrain });
    }

    const claimIds = freshUnnotified.map((m) => m.id);
    const claimed: Array<{ id: string; full_name: string; inviter_id: string | null }> = [];
    const notifiedTimestamp = new Date().toISOString();
    for (let i = 0; i < claimIds.length; i += 100) {
      const idChunk = claimIds.slice(i, i + 100);
      const { data: claimedChunk } = await adminClient
        .from("members")
        .update({ inviter_notified_at: notifiedTimestamp })
        .in("id", idChunk)
        .is("inviter_notified_at", null)
        .select("id, full_name, inviter_id");
      if (claimedChunk?.length) {
        claimed.push(...claimedChunk);
      }
    }

    if (claimed.length === 0) {
      const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, adminClient, RESEND_API_KEY, RESEND_FROM_EMAIL);
      return jsonResponse({ success: true, skipped: true, churchAlertDrain });
    }

    // Group claimed members by inviter_id (usually 1 inviter for batch/single)
    const inviterIds = Array.from(new Set(claimed.map((m) => m.inviter_id).filter(Boolean))) as string[];
    let resendId: string | undefined;

    if (inviterIds.length > 0 && RESEND_API_KEY && RESEND_FROM_EMAIL && !RESEND_FROM_EMAIL.includes("@resend.dev")) {
      const primaryInviterId = inviterIds[0];
      const { data: inviter } = await adminClient
        .from("inviters")
        .select("full_name, email")
        .eq("id", primaryInviterId)
        .single();

      if (inviter?.email) {
        const names = claimed.map((m) => escapeHtml(m.full_name));
        const safeInviter = escapeHtml(inviter.full_name);

        let subject: string;
        let html: string;

        if (names.length === 1) {
          const safeMember = names[0];
          subject = `New member registration: ${String(claimed[0].full_name).replace(/[\r\n]/g, " ").slice(0, 100)}`;
          html = `
            <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1f2937;">
              <h2 style="margin: 0 0 12px;">New member registered</h2>
              <p style="margin: 0 0 12px;">Hello ${safeInviter},</p>
              <p style="margin: 0 0 12px;"><strong>${safeMember}</strong> just registered through your invitation.</p>
              <p style="margin: 0;">Thank you for helping grow the Korle Bu Stands in Worship movement.</p>
            </div>
          `;
        } else {
          const previewList = names
            .slice(0, 25)
            .map((n) => `<li style="margin: 4px 0;">${n}</li>`)
            .join("");
          const extraNote = names.length > 25 ? `<p style="margin: 8px 0 0; color: #6b7280;">...and ${names.length - 25} more contacts.</p>` : "";
          subject = `${names.length} new attendees registered under your invitation`;
          html = `
            <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1f2937;">
              <h2 style="margin: 0 0 12px;">${names.length} new attendees registered</h2>
              <p style="margin: 0 0 12px;">Hello ${safeInviter},</p>
              <p style="margin: 0 0 12px;"><strong>${names.length} attendees</strong> were just registered on your behalf:</p>
              <ul style="margin: 0 0 14px; padding-left: 20px;">${previewList}</ul>
              ${extraNote}
              <p style="margin: 0;">Thank you for helping grow the Korle Bu Stands in Worship movement.</p>
            </div>
          `;
        }

        try {
          const programsEmail = Deno.env.get("PROGRAMS_EMAIL") || DEFAULT_PROGRAMS_EMAIL;
          const forwardToEmail = Deno.env.get("PROGRAMS_FORWARD_EMAIL") || DEFAULT_FORWARD_TO_EMAIL;
          const toRecipients = expandProgramForwardRecipients([inviter.email], programsEmail, forwardToEmail);
          const resendResponse = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: RESEND_FROM_EMAIL,
              to: toRecipients,
              reply_to: [programsEmail],
              subject,
              html,
            }),
            signal: AbortSignal.timeout(10_000),
          });
          if (resendResponse.ok) {
            const resendData = await resendResponse.json();
            resendId = resendData?.id;
          } else {
            const errBody = await resendResponse.text().catch(() => "");
            console.error("Resend inviter API failed", resendResponse.status, errBody.slice(0, 300));
          }
        } catch (emailErr) {
          console.error("Resend inviter request threw:", emailErr instanceof Error ? emailErr.message : "Unknown");
        }
      }
    }

    // Wake church-email-alerts worker so registered admins receive immediate Resend notification
    const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, adminClient, RESEND_API_KEY, RESEND_FROM_EMAIL);

    return jsonResponse({
      success: true,
      id: resendId,
      notifiedCount: claimed.length,
      churchAlertDrain,
    });
  } catch (error: any) {
    return jsonResponse({ error: error?.message || "Unknown error" }, 500);
  }
});
