import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.98.0";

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

async function wakeChurchEmailAlertsDrain(supabaseUrl: string, serviceKey: string): Promise<{ triggered: boolean; status?: number }> {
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
    }
    return { triggered: res.ok, status: res.status };
  } catch (err) {
    console.warn("Failed waking church-email-alerts drain:", err instanceof Error ? err.message : "Unknown error");
    return { triggered: false };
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
        rawMemberIds
          .filter((id: unknown): id is string => typeof id === "string" && UUID_REGEX.test(id))
          .slice(0, 500),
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

      const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      return jsonResponse({ success: true, churchAlertDrain });
    }

    // Case 2: Single or batch member registration
    const targetIds = batchMemberIds.length > 0 ? batchMemberIds : [singleMemberId!];
    const { data: memberRows, error: memberError } = await adminClient
      .from("members")
      .select("id, full_name, inviter_id, created_at, inviter_notified_at")
      .in("id", targetIds);

    if (memberError || !memberRows || memberRows.length === 0) {
      return jsonResponse({ error: "Member record not found" }, 404);
    }

    const nowMs = Date.now();
    const freshUnnotified = memberRows.filter(
      (m) => !m.inviter_notified_at && nowMs - new Date(m.created_at).getTime() <= 10 * 60 * 1000,
    );

    if (freshUnnotified.length === 0) {
      const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
      return jsonResponse({ success: true, skipped: true, churchAlertDrain });
    }

    const claimIds = freshUnnotified.map((m) => m.id);
    const { data: claimed } = await adminClient
      .from("members")
      .update({ inviter_notified_at: new Date().toISOString() })
      .in("id", claimIds)
      .is("inviter_notified_at", null)
      .select("id, full_name, inviter_id");

    if (!claimed || claimed.length === 0) {
      const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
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
          const resendResponse = await fetch("https://api.resend.com/emails", {
            method: "POST",
            headers: {
              Authorization: `Bearer ${RESEND_API_KEY}`,
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              from: RESEND_FROM_EMAIL,
              to: [inviter.email],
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

    // Wake church-email-alerts worker so assigned church admins receive immediate Resend notification
    const churchAlertDrain = await wakeChurchEmailAlertsDrain(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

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
