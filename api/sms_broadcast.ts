import {
  DEFAULT_BMS_SENDER_ID,
  authorizeSmsAdminRequest,
  dispatchSingleBmsSmsMessage,
  fetchSupabaseJson,
  generateServerKswCode,
  normalizeServerPhoneToE164,
  patchSupabaseJson,
  postSupabaseJson,
  readJsonBody,
  renderServerSmsTemplate,
  resolveBmsSmsConfig,
  resolveSupabaseServerEnv,
  sendJson,
  validateServerHttpUrl,
  type VercelRequest,
  type VercelResponse,
} from "./_shared.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MemberRow {
  id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  location?: string | null;
  church_id: string | null;
  program_id?: string | null;
  churches?: { name?: string | null } | null;
}

interface OnlineRegistrantDbRow {
  id: string;
  full_name?: string | null;
  email?: string | null;
  phone?: string | null;
  access_code?: string | null;
}

interface BroadcastRow {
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
  status: string;
  created_at: string;
  completed_at: string | null;
}

interface MessageRow {
  id: string;
  broadcast_id: string | null;
  attendee_id: string | null;
  attendee_name: string | null;
  phone_raw: string;
  phone_e164: string;
  rendered_message: string;
  status: string;
  provider_message_id: string | null;
  error_message: string | null;
  sent_at: string | null;
  created_at: string;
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

function sleep(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function chunkList<T>(items: readonly T[], size = 15): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

async function fetchMembersForAction(params: {
  supabaseUrl: string;
  queryKey: string;
  recipientIds: string[];
  enforcedChurchId: string | null;
}): Promise<{ ok: boolean; rows: MemberRow[] }> {
  const { supabaseUrl, queryKey, recipientIds, enforcedChurchId } = params;
  const rows: MemberRow[] = [];

  for (const idChunk of chunkList(recipientIds, 80)) {
    const idFilter = `id=in.(${idChunk.map(encodeURIComponent).join(",")})`;
    const churchFilter = enforcedChurchId ? `&church_id=eq.${encodeURIComponent(enforcedChurchId)}` : "";
    const res = await fetchSupabaseJson<MemberRow[]>(
      supabaseUrl,
      queryKey,
      `members?${idFilter}${churchFilter}&select=id,full_name,phone,email,location,church_id,program_id,churches(name)`,
    );
    if (!res.ok) return { ok: false, rows: [] };
    rows.push(...(res.data ?? []));
  }

  return { ok: true, rows };
}

async function deleteMemberRow(params: {
  supabaseUrl: string;
  apiKey: string;
  memberId: string;
  enforcedChurchId: string | null;
}): Promise<boolean> {
  const { supabaseUrl, apiKey, memberId, enforcedChurchId } = params;
  const churchFilter = enforcedChurchId ? `&church_id=eq.${encodeURIComponent(enforcedChurchId)}` : "";
  try {
    const res = await fetch(
      `${supabaseUrl.replace(/\/$/, "")}/rest/v1/members?id=eq.${encodeURIComponent(memberId)}${churchFilter}`,
      {
        method: "DELETE",
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
          Accept: "application/json",
          Prefer: "return=representation",
        },
      },
    );
    return res.ok;
  } catch {
    return false;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    sendJson(res, 200, { ok: true });
    return;
  }

  const { supabaseUrl, serviceRoleKey, anonKey } = resolveSupabaseServerEnv();
  const auth = await authorizeSmsAdminRequest({
    req,
    supabaseUrl,
    serviceRoleKey,
    anonKey,
  });

  if (auth.authorized === false) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  const dbKey = serviceRoleKey || auth.bearerToken;
  if (!supabaseUrl || !dbKey) {
    sendJson(res, 503, { error: "Supabase backend credentials are not configured on the server." });
    return;
  }

  if (req.method === "GET") {
    const broadcastId = getQueryParam(req, "broadcastId");

    if (broadcastId) {
      if (!UUID_REGEX.test(broadcastId)) {
        sendJson(res, 400, { error: "Invalid broadcastId parameter." });
        return;
      }

      const bRes = await fetchSupabaseJson<BroadcastRow[]>(
        supabaseUrl,
        dbKey,
        `sms_broadcasts?id=eq.${encodeURIComponent(broadcastId)}&limit=1`,
      );
      const broadcast = bRes.data?.[0];
      if (!bRes.ok || !broadcast) {
        sendJson(res, 404, { error: "SMS broadcast not found." });
        return;
      }
      if (auth.role === "church_admin" && broadcast.church_id !== auth.churchId) {
        sendJson(res, 403, { error: "Access restricted to your assigned church." });
        return;
      }

      const mRes = await fetchSupabaseJson<MessageRow[]>(
        supabaseUrl,
        dbKey,
        `sms_messages?broadcast_id=eq.${encodeURIComponent(broadcastId)}&order=created_at.asc&limit=1000`,
      );

      sendJson(res, 200, {
        ok: true,
        broadcast,
        messages: mRes.ok ? (mRes.data ?? []) : [],
      });
      return;
    }

    const churchFilter =
      auth.role === "church_admin" && auth.churchId
        ? `church_id=eq.${encodeURIComponent(auth.churchId)}&`
        : "";
    const listRes = await fetchSupabaseJson<BroadcastRow[]>(
      supabaseUrl,
      dbKey,
      `sms_broadcasts?${churchFilter}order=created_at.desc&limit=20`,
    );

    sendJson(res, listRes.ok ? 200 : 502, {
      ok: listRes.ok,
      broadcasts: listRes.ok ? (listRes.data ?? []) : [],
      ...(listRes.ok ? {} : { error: "Failed to load SMS broadcast history." }),
    });
    return;
  }

  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method Not Allowed" });
    return;
  }

  const body = await readJsonBody<Record<string, unknown>>(req);
  const action = String(body.action ?? "start_broadcast").trim();
  const smsConfig = resolveBmsSmsConfig();

  if (action === "test_send") {
    const phoneNorm = normalizeServerPhoneToE164(body.phone);
    if (!phoneNorm.ok) {
      sendJson(res, 400, {
        error: "Enter a valid Ghana (024XXXXXXX) or E.164 (+23324XXXXXXX) phone number.",
      });
      return;
    }

    const linkCheck = validateServerHttpUrl(body.targetLink);
    if (!linkCheck.ok) {
      sendJson(res, 400, { error: linkCheck.error });
      return;
    }

    const template = String(body.messageTemplate ?? "").trim();
    if (!template || template.length > 1600) {
      sendJson(res, 400, { error: "SMS template must be between 1 and 1600 characters." });
      return;
    }

    if (smsConfig.ok === false) {
      sendJson(res, 503, {
        error: smsConfig.error,
        missingEnvVars: smsConfig.missingEnvVars,
      });
      return;
    }

    const sampleName = String(body.sampleName ?? "").trim() || "Test Admin";
    const sampleChurch = String(body.sampleChurch ?? "").trim() || "Korle Bu Central";
    const sampleCode = String(body.sampleCode ?? "").trim() || "KSW1234";

    const renderedMessage = renderServerSmsTemplate(template, {
      name: sampleName,
      link: linkCheck.url,
      code: sampleCode,
      church: sampleChurch,
    });

    const sendRes = await dispatchSingleBmsSmsMessage({
      config: smsConfig,
      toE164: phoneNorm.e164,
      message: renderedMessage,
    });

    if (!sendRes.ok) {
      sendJson(res, sendRes.statusCode >= 400 && sendRes.statusCode < 500 ? 400 : 502, {
        ok: false,
        error: sendRes.error || "Failed to send test SMS message.",
        phoneE164: phoneNorm.e164,
      });
      return;
    }

    sendJson(res, 200, {
      ok: true,
      provider: "bms_sms",
      senderId: smsConfig.senderId,
      phoneE164: phoneNorm.e164,
      providerMessageId: sendRes.providerMessageId ?? null,
      renderedMessage,
    });
    return;
  }

  if (action === "migrate_to_online") {
    const rawIds = Array.isArray(body.attendeeIds) ? body.attendeeIds : [];
    const attendeeIds = Array.from(
      new Set(rawIds.map((id) => String(id ?? "").trim()).filter((id) => UUID_REGEX.test(id))),
    );
    if (attendeeIds.length === 0) {
      sendJson(res, 400, { error: "Select at least one attendee to migrate to the online list." });
      return;
    }

    const removeFromMembers = body.removeFromMembers !== false;
    const rawStreamUrl = String(body.streamUrl ?? "").trim();
    const linkCheck = rawStreamUrl ? validateServerHttpUrl(rawStreamUrl) : null;
    if (linkCheck && !linkCheck.ok) {
      sendJson(res, 400, { error: linkCheck.error });
      return;
    }
    const streamUrl = linkCheck?.url || "";
    const customMessage = String(body.customMessage ?? "").trim();

    const enforcedChurchId = auth.role === "church_admin" ? auth.churchId : null;
    const membersRes = await fetchMembersForAction({
      supabaseUrl,
      queryKey: dbKey,
      recipientIds: attendeeIds,
      enforcedChurchId,
    });

    if (!membersRes.ok) {
      sendJson(res, 502, { error: "Failed to load selected attendees from database." });
      return;
    }
    if (membersRes.rows.length === 0) {
      sendJson(res, 400, { error: "No matching attendees found within your authorized scope." });
      return;
    }

    const existingOnlineRes = await fetchSupabaseJson<OnlineRegistrantDbRow[]>(
      supabaseUrl,
      dbKey,
      "online_registrants?select=id,full_name,email,phone,access_code&limit=5000",
    );

    const existingRows = existingOnlineRes.ok ? (existingOnlineRes.data ?? []) : [];
    const usedCodes = new Set<string>();
    const existingByEmail = new Map<string, OnlineRegistrantDbRow>();
    const existingByPhoneName = new Map<string, OnlineRegistrantDbRow>();

    for (const row of existingRows) {
      const code = String(row.access_code ?? "").trim().toUpperCase();
      if (code) usedCodes.add(code);
      const em = String(row.email ?? "").trim().toLowerCase();
      if (em && !em.endsWith("@online.ksw.local")) {
        existingByEmail.set(em, row);
      }
      const pNorm = normalizeServerPhoneToE164(row.phone);
      const nm = String(row.full_name ?? "").trim().toLowerCase();
      if (pNorm.ok && nm) {
        existingByPhoneName.set(`${pNorm.e164}:${nm}`, row);
      }
    }

    const results: Array<{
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
    }> = [];

    for (const member of membersRes.rows) {
      const fullName = String(member.full_name ?? "").trim() || "Friend";
      const phoneCheck = normalizeServerPhoneToE164(member.phone);

      if (!phoneCheck.ok) {
        results.push({
          attendeeId: member.id,
          fullName,
          phoneRaw: phoneCheck.raw || "—",
          phoneE164: "",
          accessCode: null,
          onlineRegistrantId: null,
          alreadyExisted: false,
          removedFromMembers: false,
          smsSent: false,
          smsError: "Invalid Phone",
          providerMessageId: null,
        });
        continue;
      }

      const rawEmail = String(member.email ?? "").trim().toLowerCase();
      const validEmail =
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) && rawEmail.length <= 254
          ? rawEmail
          : `migrated-${member.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 12)}@online.ksw.local`;

      const existing =
        (rawEmail && existingByEmail.get(rawEmail)) ||
        existingByPhoneName.get(`${phoneCheck.e164}:${fullName.toLowerCase()}`) ||
        null;

      let onlineRegistrantId: string | null = existing?.id ?? null;
      let accessCode: string | null = existing?.access_code
        ? String(existing.access_code).trim().toUpperCase()
        : null;
      const alreadyExisted = Boolean(existing?.id && accessCode);

      if (!alreadyExisted) {
        const churchName = member.churches?.name?.trim() || "";
        const rawAddr = String(member.location ?? "").trim();
        const residentialAddress =
          rawAddr.length >= 3
            ? rawAddr.slice(0, 500)
            : churchName.length >= 3
            ? churchName.slice(0, 500)
            : "Accra, Ghana";

        let inserted: OnlineRegistrantDbRow | null = null;
        for (let attempt = 0; attempt < 8; attempt++) {
          let candidate = generateServerKswCode();
          while (usedCodes.has(candidate)) {
            candidate = generateServerKswCode();
          }

          const insertRes = await postSupabaseJson<OnlineRegistrantDbRow[]>(
            supabaseUrl,
            dbKey,
            "online_registrants",
            {
              program_id: member.program_id ?? null,
              full_name: fullName.slice(0, 200),
              email: validEmail,
              phone: phoneCheck.e164,
              residential_address: residentialAddress,
              social_platform: "Direct SMS",
              social_handle: phoneCheck.e164,
              preferred_stream_platform: "Website",
              access_code: candidate,
              confirmed: true,
              attended: false,
            },
          );

          if (insertRes.ok && insertRes.data?.[0]?.id) {
            inserted = insertRes.data[0];
            usedCodes.add(candidate);
            break;
          }

          // Fallback via SECURITY DEFINER RPC when serviceRoleKey is unavailable
          if ((insertRes.status === 401 || insertRes.status === 403) && auth.bearerToken) {
            const rpcRes = await postSupabaseJson<OnlineRegistrantDbRow>(
              supabaseUrl,
              auth.bearerToken,
              "rpc/register_online_participant",
              {
                p_full_name: fullName.slice(0, 200),
                p_email: validEmail,
                p_phone: phoneCheck.e164,
                p_residential_address: residentialAddress,
                p_social_platform: "Direct SMS",
                p_social_handle: phoneCheck.e164,
                p_preferred_stream_platform: "Website",
              },
            );
            if (rpcRes.ok && rpcRes.data?.access_code) {
              inserted = rpcRes.data;
              usedCodes.add(String(rpcRes.data.access_code).toUpperCase());
              break;
            }
          }
        }

        if (!inserted || !inserted.access_code) {
          results.push({
            attendeeId: member.id,
            fullName,
            phoneRaw: phoneCheck.raw,
            phoneE164: phoneCheck.e164,
            accessCode: null,
            onlineRegistrantId: null,
            alreadyExisted: false,
            removedFromMembers: false,
            smsSent: false,
            smsError: "Could not create online attendance record.",
            providerMessageId: null,
          });
          continue;
        }

        onlineRegistrantId = inserted.id;
        accessCode = String(inserted.access_code).trim().toUpperCase();
        existingByPhoneName.set(`${phoneCheck.e164}:${fullName.toLowerCase()}`, inserted);
        if (!validEmail.endsWith("@online.ksw.local")) {
          existingByEmail.set(validEmail, inserted);
        }
      }

      const defaultCongratulations = `Congratulations ${fullName}! You have been registered to join Korle Bu Stands in Worship 2026 online. Your access code is ${accessCode}.${
        streamUrl ? ` Watch live: ${streamUrl}` : " Enter this code on the Live page to watch."
      }`;
      const smsText = customMessage
        ? renderServerSmsTemplate(customMessage, {
            name: fullName,
            code: accessCode || "KSW0000",
            link: streamUrl,
            church: member.churches?.name?.trim() || "Korle Bu Stands in Worship",
          })
        : defaultCongratulations;

      let smsSent = false;
      let smsError: string | null = null;
      let providerMessageId: string | null = null;

      if (smsConfig.ok === false) {
        smsError = smsConfig.error;
      } else {
        const sendRes = await dispatchSingleBmsSmsMessage({
          config: smsConfig,
          toE164: phoneCheck.e164,
          message: smsText,
        });
        smsSent = sendRes.ok;
        providerMessageId = sendRes.providerMessageId ?? null;
        smsError = sendRes.ok ? null : sendRes.error || "Failed to send SMS.";
      }

      let removedFromMembers = false;
      if (removeFromMembers && onlineRegistrantId) {
        removedFromMembers = await deleteMemberRow({
          supabaseUrl,
          apiKey: dbKey,
          memberId: member.id,
          enforcedChurchId,
        });
      }

      results.push({
        attendeeId: member.id,
        fullName,
        phoneRaw: phoneCheck.raw,
        phoneE164: phoneCheck.e164,
        accessCode,
        onlineRegistrantId,
        alreadyExisted,
        removedFromMembers,
        smsSent,
        smsError,
        providerMessageId,
      });
    }

    const migratedCount = results.filter((r) => Boolean(r.accessCode)).length;
    const smsSentCount = results.filter((r) => r.smsSent).length;
    const smsFailedCount = results.filter((r) => !r.smsSent).length;

    sendJson(res, 200, {
      ok: migratedCount > 0,
      senderId: smsConfig.ok ? smsConfig.senderId : DEFAULT_BMS_SENDER_ID,
      migratedCount,
      smsSentCount,
      smsFailedCount,
      results,
    });
    return;
  }

  if (action !== "start_broadcast") {
    sendJson(res, 400, { error: "Unsupported SMS action." });
    return;
  }

  const title = String(body.title ?? "").trim().slice(0, 200);
  const template = String(body.messageTemplate ?? "").trim();
  const linkCheck = validateServerHttpUrl(body.targetLink);
  const rawIds = Array.isArray(body.recipientIds) ? body.recipientIds : [];
  const recipientIds = Array.from(
    new Set(rawIds.map((id) => String(id ?? "").trim()).filter((id) => UUID_REGEX.test(id))),
  );

  if (!title) {
    sendJson(res, 400, { error: "Broadcast campaign title is required." });
    return;
  }
  if (!linkCheck.ok) {
    sendJson(res, 400, { error: linkCheck.error });
    return;
  }
  if (!template || template.length > 1600) {
    sendJson(res, 400, { error: "SMS template must be between 1 and 1600 characters." });
    return;
  }
  if (recipientIds.length === 0) {
    sendJson(res, 400, { error: "Select at least one attendee to dispatch an SMS broadcast." });
    return;
  }

  if (smsConfig.ok === false) {
    sendJson(res, 503, {
      error: smsConfig.error,
      missingEnvVars: smsConfig.missingEnvVars,
    });
    return;
  }

  const requestedChurchId =
    typeof body.churchId === "string" && UUID_REGEX.test(body.churchId) ? body.churchId : null;
  if (
    auth.role === "church_admin" &&
    requestedChurchId &&
    requestedChurchId !== auth.churchId
  ) {
    sendJson(res, 403, { error: "Church admins can only broadcast to their assigned church." });
    return;
  }

  const enforcedChurchId = auth.role === "church_admin" ? auth.churchId : null;
  const effectiveChurchId = auth.role === "church_admin" ? auth.churchId : requestedChurchId;

  const membersRes = await fetchMembersForAction({
    supabaseUrl,
    queryKey: dbKey,
    recipientIds,
    enforcedChurchId,
  });

  if (!membersRes.ok) {
    sendJson(res, 502, { error: "Failed to load selected attendees from database." });
    return;
  }

  if (membersRes.rows.length === 0) {
    sendJson(res, 400, { error: "No matching attendees found within your authorized scope." });
    return;
  }

  // Enrich with KSW online codes when email/phone matches an online registrant
  const onlineRes = await fetchSupabaseJson<OnlineRegistrantDbRow[]>(
    supabaseUrl,
    dbKey,
    "online_registrants?select=email,phone,access_code&limit=2000",
  );
  const codeByEmail = new Map<string, string>();
  const codeByPhone = new Map<string, string>();
  for (const reg of onlineRes.ok ? (onlineRes.data ?? []) : []) {
    const code = String(reg.access_code ?? "").trim().toUpperCase();
    if (!code) continue;
    if (reg.email) codeByEmail.set(reg.email.trim().toLowerCase(), code);
    const pNorm = normalizeServerPhoneToE164(reg.phone);
    if (pNorm.ok) codeByPhone.set(pNorm.e164, code);
  }

  const broadcastInsertRes = await postSupabaseJson<BroadcastRow[]>(
    supabaseUrl,
    dbKey,
    "sms_broadcasts",
    {
      title,
      message_template: template,
      target_link: linkCheck.url,
      sender_id: smsConfig.senderId,
      provider: "bms_sms",
      total_recipients: membersRes.rows.length,
      successful_count: 0,
      failed_count: 0,
      created_by: auth.userId,
      church_id: effectiveChurchId,
      status: "processing",
    },
  );

  const broadcast = broadcastInsertRes.data?.[0];
  if (!broadcastInsertRes.ok || !broadcast) {
    sendJson(res, 502, {
      error: broadcastInsertRes.errorText || "Failed to initialize SMS broadcast record.",
    });
    return;
  }

  const seenE164 = new Set<string>();
  const pendingQueue: Array<{
    messageId: string;
    attendeeId: string;
    attendeeName: string;
    phoneE164: string;
    renderedMessage: string;
  }> = [];
  const allMessages: MessageRow[] = [];

  let successfulCount = 0;
  let failedCount = 0;

  const initialPayloads: Array<Record<string, unknown>> = [];
  const memberVarsByAttendeeId = new Map<
    string,
    { name: string; phoneE164: string; rendered: string }
  >();

  for (const member of membersRes.rows) {
    const phoneCheck = normalizeServerPhoneToE164(member.phone);
    const churchName = member.churches?.name?.trim() || "Korle Bu Stands in Worship";
    const emailCode = member.email ? codeByEmail.get(member.email.trim().toLowerCase()) : undefined;
    const phoneCode = phoneCheck.ok ? codeByPhone.get(phoneCheck.e164) : undefined;
    const accessCode =
      emailCode ||
      phoneCode ||
      `KSW-${member.id.replace(/[^a-zA-Z0-9]/g, "").slice(0, 4).toUpperCase()}`;

    const vars = {
      name: member.full_name?.trim() || "Friend",
      link: linkCheck.url,
      code: accessCode,
      church: churchName,
    };
    const rendered = renderServerSmsTemplate(template, vars);

    if (!phoneCheck.ok) {
      failedCount += 1;
      initialPayloads.push({
        broadcast_id: broadcast.id,
        attendee_id: member.id,
        attendee_name: vars.name,
        phone_raw: phoneCheck.raw || "—",
        phone_e164: "",
        rendered_message: rendered,
        status: "failed",
        error_message: "Invalid Phone",
      });
      continue;
    }

    if (seenE164.has(phoneCheck.e164)) {
      failedCount += 1;
      initialPayloads.push({
        broadcast_id: broadcast.id,
        attendee_id: member.id,
        attendee_name: vars.name,
        phone_raw: phoneCheck.raw,
        phone_e164: phoneCheck.e164,
        rendered_message: rendered,
        status: "failed",
        error_message: "Duplicate phone in batch",
      });
      continue;
    }

    seenE164.add(phoneCheck.e164);
    memberVarsByAttendeeId.set(member.id, {
      name: vars.name,
      phoneE164: phoneCheck.e164,
      rendered,
    });
    initialPayloads.push({
      broadcast_id: broadcast.id,
      attendee_id: member.id,
      attendee_name: vars.name,
      phone_raw: phoneCheck.raw,
      phone_e164: phoneCheck.e164,
      rendered_message: rendered,
      status: "pending",
    });
  }

  for (const payloadChunk of chunkList(initialPayloads, 100)) {
    const insertRes = await postSupabaseJson<MessageRow[]>(
      supabaseUrl,
      dbKey,
      "sms_messages",
      payloadChunk,
    );
    if (insertRes.ok && insertRes.data) {
      for (const msgRow of insertRes.data) {
        allMessages.push(msgRow);
        if (msgRow.status === "pending" && msgRow.attendee_id) {
          const metaVars = memberVarsByAttendeeId.get(msgRow.attendee_id);
          if (metaVars) {
            pendingQueue.push({
              messageId: msgRow.id,
              attendeeId: msgRow.attendee_id,
              attendeeName: metaVars.name,
              phoneE164: metaVars.phoneE164,
              renderedMessage: metaVars.rendered,
            });
          }
        }
      }
    }
  }

  // Batch send valid pending SMS messages (chunks of 15 with 300ms pause)
  const batches = chunkList(pendingQueue, 15);
  for (let idx = 0; idx < batches.length; idx++) {
    const batch = batches[idx];
    for (const item of batch) {
      const checkRes = await fetchSupabaseJson<Array<{ status: string }>>(
        supabaseUrl,
        dbKey,
        `sms_messages?id=eq.${encodeURIComponent(item.messageId)}&select=status&limit=1`,
      );
      const currentStatus = checkRes.data?.[0]?.status;
      if (currentStatus === "sent" || currentStatus === "delivered") {
        continue;
      }

      const sendRes = await dispatchSingleBmsSmsMessage({
        config: smsConfig,
        toE164: item.phoneE164,
        message: item.renderedMessage,
      });

      const nowIso = new Date().toISOString();
      if (sendRes.ok) {
        successfulCount += 1;
        await patchSupabaseJson(
          supabaseUrl,
          dbKey,
          `sms_messages?id=eq.${encodeURIComponent(item.messageId)}`,
          {
            status: "sent",
            provider_message_id: sendRes.providerMessageId ?? null,
            error_message: null,
            sent_at: nowIso,
          },
          "return=minimal",
        );
        const idxInAll = allMessages.findIndex((m) => m.id === item.messageId);
        if (idxInAll >= 0) {
          allMessages[idxInAll] = {
            ...allMessages[idxInAll],
            status: "sent",
            provider_message_id: sendRes.providerMessageId ?? null,
            error_message: null,
            sent_at: nowIso,
          };
        }
      } else {
        failedCount += 1;
        const errMsg = (sendRes.error || `BMS SMS HTTP ${sendRes.statusCode}`).slice(0, 500);
        await patchSupabaseJson(
          supabaseUrl,
          dbKey,
          `sms_messages?id=eq.${encodeURIComponent(item.messageId)}`,
          {
            status: "failed",
            error_message: errMsg,
          },
          "return=minimal",
        );
        const idxInAll = allMessages.findIndex((m) => m.id === item.messageId);
        if (idxInAll >= 0) {
          allMessages[idxInAll] = {
            ...allMessages[idxInAll],
            status: "failed",
            error_message: errMsg,
          };
        }
      }
    }

    await patchSupabaseJson(
      supabaseUrl,
      dbKey,
      `sms_broadcasts?id=eq.${encodeURIComponent(broadcast.id)}`,
      {
        successful_count: successfulCount,
        failed_count: failedCount,
      },
      "return=minimal",
    );

    if (idx < batches.length - 1) {
      await sleep(300);
    }
  }

  const finalStatus =
    successfulCount === 0 && failedCount > 0 ? "failed" : "completed";
  const completedAt = new Date().toISOString();

  const updatedBroadcastRes = await patchSupabaseJson<BroadcastRow[]>(
    supabaseUrl,
    dbKey,
    `sms_broadcasts?id=eq.${encodeURIComponent(broadcast.id)}`,
    {
      successful_count: successfulCount,
      failed_count: failedCount,
      status: finalStatus,
      completed_at: completedAt,
    },
  );

  const finalBroadcast = updatedBroadcastRes.data?.[0] ?? {
    ...broadcast,
    successful_count: successfulCount,
    failed_count: failedCount,
    status: finalStatus,
    completed_at: completedAt,
  };

  sendJson(res, 200, {
    ok: finalStatus !== "failed",
    broadcast: finalBroadcast,
    messages: allMessages,
  });
}
