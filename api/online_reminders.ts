import {
  DEFAULT_PROGRAM_DATE_YMD,
  authorizeReminderRequest,
  extractProgramDateYmd,
  fetchSupabaseJson,
  getDueReminderMilestone,
  isReminderMilestoneDays,
  isValidEmailAddress,
  normalizeEmailAddress,
  postSupabaseJson,
  readJsonBody,
  renderOnlineCountdownReminderEmail,
  resolveResendConfig,
  resolveSiteAndLogoUrls,
  resolveSupabaseServerEnv,
  sendJson,
  sendViaResend,
  type ReminderMilestoneDays,
  type VercelRequest,
  type VercelResponse,
} from "./_shared.js";

interface OnlineRegistrantReminderRow {
  id: string;
  full_name: string;
  email: string;
  access_code: string;
  confirmed: boolean;
}

interface ReminderRequestBody extends Record<string, unknown> {
  milestoneDays?: number;
  programDate?: string;
}

function getQueryParam(req: VercelRequest, name: string): string | undefined {
  if (req.query && typeof req.query[name] === "string") {
    return req.query[name] as string;
  }
  const url = req.url || "";
  const queryStart = url.indexOf("?");
  if (queryStart === -1) return undefined;
  const params = new URLSearchParams(url.slice(queryStart));
  return params.get(name) ?? undefined;
}

async function fetchAllConfirmedRegistrants(
  supabaseUrl: string,
  serviceRoleKey: string,
): Promise<{ ok: boolean; rows: OnlineRegistrantReminderRow[]; status?: number }> {
  const rows: OnlineRegistrantReminderRow[] = [];
  const pageSize = 1000;
  let offset = 0;

  while (true) {
    const res = await fetchSupabaseJson<OnlineRegistrantReminderRow[]>(
      supabaseUrl,
      serviceRoleKey,
      `online_registrants?confirmed=eq.true&select=id,full_name,email,access_code,confirmed&order=created_at.asc&limit=${pageSize}&offset=${offset}`,
    );
    if (!res.ok) {
      return { ok: false, rows: [], status: res.status };
    }
    const batch = res.data ?? [];
    rows.push(...batch);
    if (batch.length < pageSize) break;
    offset += pageSize;
  }

  return { ok: true, rows };
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method !== "GET" && req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  const { supabaseUrl, serviceRoleKey, anonKey } = resolveSupabaseServerEnv();
  const auth = await authorizeReminderRequest({
    req,
    supabaseUrl,
    serviceRoleKey,
    anonKey,
  });

  if (auth.authorized === false) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  if (!supabaseUrl || !serviceRoleKey) {
    sendJson(res, 503, {
      error: "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required on the server.",
    });
    return;
  }

  const body =
    req.method === "POST" ? await readJsonBody<ReminderRequestBody>(req) : ({} as ReminderRequestBody);
  const queryDays = getQueryParam(req, "forceDays") ?? getQueryParam(req, "milestoneDays");
  const requestedDays = body.milestoneDays ?? (queryDays ? Number(queryDays) : undefined);

  let programDateYmd = extractProgramDateYmd(
    typeof body.programDate === "string" ? body.programDate : undefined,
  );

  if (!body.programDate) {
    const activePrograms = await fetchSupabaseJson<Array<{ start_date?: string | null }>>(
      supabaseUrl,
      serviceRoleKey,
      "programs?is_active=eq.true&select=start_date&limit=1",
    );
    if (activePrograms.ok && activePrograms.data?.[0]?.start_date) {
      programDateYmd = extractProgramDateYmd(activePrograms.data[0].start_date);
    } else {
      programDateYmd = DEFAULT_PROGRAM_DATE_YMD;
    }
  }

  let milestoneDays: ReminderMilestoneDays | null = null;
  if (requestedDays !== undefined) {
    if (!isReminderMilestoneDays(requestedDays)) {
      sendJson(res, 400, {
        error: "milestoneDays must be one of 10, 8, 6, 4, 2, or 1.",
      });
      return;
    }
    milestoneDays = requestedDays;
  } else {
    milestoneDays = getDueReminderMilestone(new Date(), programDateYmd);
  }

  if (milestoneDays === null) {
    sendJson(res, 200, {
      skipped: true,
      sentCount: 0,
      programDateYmd,
      reason: "Today is not one of the scheduled reminder days (10, 8, 6, 4, 2, or 1 days before program).",
    });
    return;
  }

  const { apiKey: resendApiKey, from: fromEmail, replyTo } = resolveResendConfig();
  if (!resendApiKey) {
    sendJson(res, 503, {
      error: "RESEND_API_KEY is not configured on the server.",
    });
    return;
  }

  const registrantsRes = await fetchAllConfirmedRegistrants(supabaseUrl, serviceRoleKey);
  if (!registrantsRes.ok) {
    sendJson(res, 502, {
      error: "Failed to load online registrants from Supabase.",
    });
    return;
  }

  const existingLogsRes = await fetchSupabaseJson<Array<{ registrant_id: string }>>(
    supabaseUrl,
    serviceRoleKey,
    `online_reminder_logs?program_date=eq.${encodeURIComponent(programDateYmd)}&milestone_days=eq.${milestoneDays}&select=registrant_id`,
  );

  const alreadySentIds = new Set(
    (existingLogsRes.ok ? existingLogsRes.data ?? [] : []).map((row) => row.registrant_id),
  );

  const { siteUrl, logoUrl } = resolveSiteAndLogoUrls(req);

  let sentCount = 0;
  let skippedAlreadySent = 0;
  let failedCount = 0;
  const errors: string[] = [];

  for (const reg of registrantsRes.rows) {
    if (!reg?.id || !isValidEmailAddress(reg.email)) continue;
    if (alreadySentIds.has(reg.id)) {
      skippedAlreadySent += 1;
      continue;
    }

    const email = normalizeEmailAddress(reg.email);
    const accessCode = String(reg.access_code || "").trim().toUpperCase();
    if (!accessCode) continue;

    const rendered = renderOnlineCountdownReminderEmail({
      fullName: reg.full_name || "Friend",
      accessCode,
      daysLeft: milestoneDays,
      programDateYmd,
      siteUrl,
      logoUrl,
    });

    const sendRes = await sendViaResend({
      apiKey: resendApiKey,
      from: fromEmail,
      to: [email],
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      replyTo,
      idempotencyKey: `ksw-reminder:${reg.id}:${milestoneDays}:${programDateYmd}`,
    });

    if (!sendRes.ok) {
      failedCount += 1;
      if (sendRes.error && errors.length < 10) {
        errors.push(sendRes.error);
      }
      continue;
    }

    sentCount += 1;
    await postSupabaseJson(
      supabaseUrl,
      serviceRoleKey,
      "online_reminder_logs?on_conflict=registrant_id,milestone_days,program_date",
      {
        registrant_id: reg.id,
        milestone_days: milestoneDays,
        program_date: programDateYmd,
        email,
        access_code: accessCode,
        resend_id: sendRes.id ?? null,
      },
      "resolution=ignore-duplicates,return=minimal",
    );
  }

  sendJson(res, failedCount > 0 && sentCount === 0 ? 502 : 200, {
    ok: sentCount > 0 || failedCount === 0,
    mode: auth.mode,
    programDateYmd,
    milestoneDays,
    totalConfirmed: registrantsRes.rows.length,
    sentCount,
    skippedAlreadySent,
    failedCount,
    ...(errors.length > 0 ? { errors } : {}),
  });
}
