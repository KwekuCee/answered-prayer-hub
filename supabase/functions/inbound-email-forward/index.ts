import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import {
  DEFAULT_FORWARD_TO_EMAIL,
  DEFAULT_PROGRAMS_EMAIL,
  buildForwardedEmailEnvelope,
  matchesProgramsMailbox,
  verifySvixSignature,
  type InboundEmailRecord,
} from "../_shared/email-forwarding.ts";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  const webhookSecret = Deno.env.get("RESEND_WEBHOOK_SECRET") ?? "";
  const resendKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const programsEmail = Deno.env.get("PROGRAMS_EMAIL") || DEFAULT_PROGRAMS_EMAIL;
  const forwardToEmail = Deno.env.get("PROGRAMS_FORWARD_EMAIL") || DEFAULT_FORWARD_TO_EMAIL;
  const fromEmail = Deno.env.get("RESEND_FROM_EMAIL") || programsEmail;

  if (!webhookSecret || !resendKey) {
    return json(
      { error: "Configure RESEND_WEBHOOK_SECRET and RESEND_API_KEY before enabling inbound forwarding" },
      503,
    );
  }

  const rawBody = await req.text();
  const isVerified = await verifySvixSignature({
    svixId: req.headers.get("svix-id"),
    svixTimestamp: req.headers.get("svix-timestamp"),
    svixSignature: req.headers.get("svix-signature"),
    rawBody,
    secret: webhookSecret,
  });

  if (!isVerified) {
    return json({ error: "Invalid webhook signature" }, 401);
  }

  let event: {
    type?: string;
    data?: {
      email_id?: string;
      from?: string;
      to?: string[];
      cc?: string[];
      subject?: string;
      message_id?: string;
      created_at?: string;
    };
  };

  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ error: "Invalid JSON payload" }, 400);
  }

  if (event.type !== "email.received" || !event.data?.email_id) {
    return json({ ok: true, ignored: true });
  }

  const emailId = event.data.email_id;
  const webhookRecipients = [
    ...(Array.isArray(event.data.to) ? event.data.to : []),
    ...(Array.isArray(event.data.cc) ? event.data.cc : []),
  ];

  // Fetch full inbound email content from Resend Receiving API
  const inboundRes = await fetch(
    `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
    {
      method: "GET",
      headers: { Authorization: `Bearer ${resendKey}` },
      signal: AbortSignal.timeout(10_000),
    },
  );

  let fullInbound: InboundEmailRecord;
  if (inboundRes.ok) {
    const fetched = await inboundRes.json();
    fullInbound = {
      email_id: emailId,
      from: String(fetched?.from ?? event.data.from ?? ""),
      to: Array.isArray(fetched?.to) ? fetched.to : webhookRecipients,
      cc: Array.isArray(fetched?.cc) ? fetched.cc : event.data.cc ?? [],
      reply_to: Array.isArray(fetched?.reply_to) ? fetched.reply_to : [],
      subject: String(fetched?.subject ?? event.data.subject ?? ""),
      html: typeof fetched?.html === "string" ? fetched.html : null,
      text: typeof fetched?.text === "string" ? fetched.text : null,
      message_id: fetched?.message_id ?? event.data.message_id ?? null,
      created_at: fetched?.created_at ?? event.data.created_at ?? null,
    };
  } else {
    fullInbound = {
      email_id: emailId,
      from: String(event.data.from ?? ""),
      to: webhookRecipients,
      cc: event.data.cc ?? [],
      subject: String(event.data.subject ?? ""),
      message_id: event.data.message_id ?? null,
      created_at: event.data.created_at ?? null,
    };
  }

  const allTargets = [...(fullInbound.to || []), ...(fullInbound.cc || [])];
  if (!matchesProgramsMailbox(allTargets, programsEmail)) {
    return json({ ok: true, skipped: true, reason: "Not addressed to programs mailbox" });
  }

  const envelope = buildForwardedEmailEnvelope(fullInbound, programsEmail, forwardToEmail);

  const forwardRes = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendKey}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `forward-programs:${emailId}`,
    },
    body: JSON.stringify({
      from: fromEmail,
      to: envelope.to,
      reply_to: envelope.reply_to,
      subject: envelope.subject,
      html: envelope.html,
      text: envelope.text,
    }),
    signal: AbortSignal.timeout(12_000),
  });

  if (!forwardRes.ok) {
    const errText = await forwardRes.text().catch(() => "");
    console.error(`Inbound forward failed [${forwardRes.status}]: ${errText.slice(0, 300)}`);
    return json({ error: "Failed forwarding copy" }, 502);
  }

  const result = await forwardRes.json();
  return json({ ok: true, forwardedId: result?.id ?? null, forwardedTo: envelope.to[0] });
});
