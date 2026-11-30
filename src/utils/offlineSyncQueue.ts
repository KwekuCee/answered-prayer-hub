export type SyncFormType =
  | "testimony"
  | "member_registration"
  | "choir_registration"
  | "dignitary_registration"
  | "prayer_point"
  | "prayer_wall"
  | "prayer_wall_pray"
  | "live_question"
  | "live_chat"
  | "live_participant"
  | "shop_order";

export type SyncOperation = "rpc" | "insert" | "upsert" | "update";

export interface QueuedSubmission {
  id: string;
  formType: SyncFormType;
  label: string;
  operation: SyncOperation;
  target: string;
  payload: Record<string, unknown>;
  onConflict?: string;
  matchColumn?: string;
  matchValue?: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
  createdAt: string;
  attempts: number;
  lastError?: string | null;
}

export interface SupabaseRequestSpec {
  url: string;
  method: "POST" | "PATCH";
  headers: Record<string, string>;
  body: string;
}

const SENSITIVE_FIELD_NAMES = new Set([
  "p_auth_code",
  "auth_code",
  "authcode",
  "password",
  "p_password",
  "secret",
  "token",
  "access_token",
  "refresh_token",
]);

export function containsSensitiveCredentialFields(payload: unknown): boolean {
  if (!payload || typeof payload !== "object") return false;
  if (Array.isArray(payload)) {
    return payload.some((item) => containsSensitiveCredentialFields(item));
  }
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (SENSITIVE_FIELD_NAMES.has(key.toLowerCase())) {
      return true;
    }
    if (value && typeof value === "object" && containsSensitiveCredentialFields(value)) {
      return true;
    }
  }
  return false;
}

export function sanitizeBaseUrl(url: string): string {
  return url.trim().replace(/\/+$/, "");
}

export function buildSupabaseRequestSpec(item: QueuedSubmission): SupabaseRequestSpec {
  const baseUrl = sanitizeBaseUrl(item.supabaseUrl);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    apikey: item.supabaseAnonKey,
    Authorization: `Bearer ${item.supabaseAnonKey}`,
  };

  if (item.operation === "rpc") {
    return {
      url: `${baseUrl}/rest/v1/rpc/${encodeURIComponent(item.target)}`,
      method: "POST",
      headers,
      body: JSON.stringify(item.payload),
    };
  }

  if (item.operation === "update") {
    const queryParts: string[] = [];
    if (item.matchColumn && item.matchValue !== undefined) {
      queryParts.push(
        `${encodeURIComponent(item.matchColumn)}=eq.${encodeURIComponent(item.matchValue)}`,
      );
    }
    const qs = queryParts.length > 0 ? `?${queryParts.join("&")}` : "";
    return {
      url: `${baseUrl}/rest/v1/${encodeURIComponent(item.target)}${qs}`,
      method: "PATCH",
      headers: {
        ...headers,
        Prefer: "return=minimal",
      },
      body: JSON.stringify(item.payload),
    };
  }

  if (item.operation === "upsert") {
    const qs = item.onConflict
      ? `?on_conflict=${encodeURIComponent(item.onConflict)}`
      : "";
    return {
      url: `${baseUrl}/rest/v1/${encodeURIComponent(item.target)}${qs}`,
      method: "POST",
      headers: {
        ...headers,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(item.payload),
    };
  }

  return {
    url: `${baseUrl}/rest/v1/${encodeURIComponent(item.target)}`,
    method: "POST",
    headers: {
      ...headers,
      Prefer: "return=minimal",
    },
    body: JSON.stringify(item.payload),
  };
}

export function isNetworkFailureError(error: unknown): boolean {
  if (!error) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return true;
  }
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === "object" && error !== null && "message" in error
        ? String((error as { message: unknown }).message)
        : String(error);

  return /Failed to fetch|NetworkError|network request failed|Load failed|ERR_INTERNET_DISCONNECTED|ERR_NETWORK_CHANGED|Request timeout|timed out|AbortError|fetch/i.test(
    message,
  );
}

export function classifySyncHttpStatus(
  status: number,
  attempts: number,
  maxRetries = 12,
): "success" | "retry" | "drop_permanent" {
  if (status >= 200 && status < 300) {
    return "success";
  }
  // Conflict / duplicate on retried write is safe to drop (already applied)
  if (status === 409) {
    return "success";
  }
  // Rate limit or timeout -> retry
  if (status === 408 || status === 425 || status === 429 || status >= 500) {
    return attempts + 1 >= maxRetries ? "drop_permanent" : "retry";
  }
  // Client/validation errors (400, 401, 403, 404, 422) will not succeed on retry
  if (status >= 400 && status < 500) {
    return "drop_permanent";
  }
  return attempts + 1 >= maxRetries ? "drop_permanent" : "retry";
}

export function createQueuedSubmission(
  input: Omit<QueuedSubmission, "id" | "createdAt" | "attempts" | "lastError"> & {
    id?: string;
    createdAt?: string;
  },
): QueuedSubmission {
  if (containsSensitiveCredentialFields(input.payload)) {
    throw new Error("Sensitive credentials cannot be stored in offline background sync queue.");
  }

  const generatedId =
    input.id ||
    (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `sync-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

  return {
    ...input,
    id: generatedId,
    createdAt: input.createdAt || new Date().toISOString(),
    attempts: 0,
    lastError: null,
  };
}

export type SupabaseRequestStrategy =
  | "public_read_rpc"
  | "public_read_get"
  | "client_queue_managed"
  | "workbox_background_sync"
  | "network_only";

const PUBLIC_READ_RPC_NAMES = new Set([
  "list_public_churches",
  "list_public_inviters",
  "list_public_churches_directory",
]);

const CLIENT_MANAGED_RPC_NAMES = new Set([
  "register_member",
  "register_members_batch",
  "register_dignitary",
  "register_special_choir",
]);

const CLIENT_MANAGED_TABLE_NAMES = new Set([
  "testimonials",
  "prayer_points",
  "prayer_wall",
  "live_questions",
  "live_chat_messages",
  "live_participants",
  "shop_orders",
]);

const PUBLIC_READ_TABLE_NAMES = new Set([
  "testimonials",
  "resources",
  "programs",
  "prayer_points",
  "prayer_wall",
  "churches",
  "bus_points",
  "live_stream_settings",
  "shop_products",
  "shop_settings",
]);

export function classifySupabaseRequest(
  pathname: string,
  method = "GET",
): SupabaseRequestStrategy {
  const upperMethod = method.toUpperCase();
  const normalizedPath = pathname.replace(/\/+$/, "");

  if (/\/(?:auth|functions)\/v1\//i.test(normalizedPath)) {
    return "network_only";
  }

  const rpcMatch = normalizedPath.match(/\/rest\/v1\/rpc\/([^/?#]+)$/i);
  if (rpcMatch) {
    const rpcName = decodeURIComponent(rpcMatch[1]).toLowerCase();
    if (PUBLIC_READ_RPC_NAMES.has(rpcName)) {
      return "public_read_rpc";
    }
    if (CLIENT_MANAGED_RPC_NAMES.has(rpcName)) {
      return "client_queue_managed";
    }
    if (upperMethod === "POST" && /^(?:list_|get_)/i.test(rpcName)) {
      return "network_only";
    }
    if (upperMethod === "POST" && /^verify_/i.test(rpcName)) {
      return "network_only";
    }
    return upperMethod === "POST" ? "workbox_background_sync" : "network_only";
  }

  const tableMatch = normalizedPath.match(/\/rest\/v1\/([^/?#]+)$/i);
  if (tableMatch) {
    const tableName = decodeURIComponent(tableMatch[1]).toLowerCase();
    if (upperMethod === "GET") {
      return PUBLIC_READ_TABLE_NAMES.has(tableName) ? "public_read_get" : "network_only";
    }
    if (upperMethod === "POST" || upperMethod === "PATCH" || upperMethod === "PUT") {
      if (CLIENT_MANAGED_TABLE_NAMES.has(tableName)) {
        return "client_queue_managed";
      }
      return upperMethod === "POST" ? "workbox_background_sync" : "network_only";
    }
  }

  return "network_only";
}

export function isSupabaseHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower.endsWith(".supabase.co") || lower.endsWith(".supabase.in");
}

export function extractInsertedMemberIdsFromRpcResponse(
  target: string,
  responseData: unknown,
): string[] {
  const normalizedTarget = target.trim().toLowerCase();
  if (normalizedTarget === "register_member") {
    if (typeof responseData === "string" && responseData.trim()) {
      return [responseData.trim()];
    }
    return [];
  }

  if (normalizedTarget === "register_members_batch") {
    if (
      responseData &&
      typeof responseData === "object" &&
      "memberIds" in responseData &&
      Array.isArray((responseData as { memberIds?: unknown }).memberIds)
    ) {
      return (responseData as { memberIds: unknown[] }).memberIds
        .map((id) => (typeof id === "string" ? id.trim() : ""))
        .filter(Boolean);
    }
    return [];
  }

  return [];
}

export function isMissingBatchRpcHttpFailure(
  status: number,
  responseText: string,
): boolean {
  if (status !== 404 && status !== 400) return false;
  return (
    /PGRST202|42883/i.test(responseText) ||
    (/register_members_batch/i.test(responseText) &&
      /could not find|does not exist/i.test(responseText))
  );
}

export function buildFallbackSingleMemberPayloads(
  batchPayload: Record<string, unknown>,
): Array<Record<string, unknown>> {
  const contactsRaw = Array.isArray(batchPayload.p_contacts)
    ? batchPayload.p_contacts
    : [];
  const inviterId =
    typeof batchPayload.p_inviter_id === "string" && batchPayload.p_inviter_id.trim()
      ? batchPayload.p_inviter_id.trim()
      : null;
  const churchId =
    typeof batchPayload.p_church_id === "string" && batchPayload.p_church_id.trim()
      ? batchPayload.p_church_id.trim()
      : null;

  const payloads: Array<Record<string, unknown>> = [];
  for (const contact of contactsRaw) {
    if (!contact || typeof contact !== "object") continue;
    const rec = contact as Record<string, unknown>;
    const fullName = typeof rec.fullName === "string" ? rec.fullName.trim() : "";
    const phone = typeof rec.phone === "string" ? rec.phone.trim() : "";
    if (!fullName || !phone) continue;
    payloads.push({
      p_full_name: fullName,
      p_phone: phone,
      p_inviter_id: inviterId,
      p_email: null,
      p_occupation: null,
      p_location: null,
      p_date_of_birth: null,
      p_church_id: churchId,
    });
  }
  return payloads;
}

export function buildInviterEmailWakeupSpec(
  supabaseUrl: string,
  supabaseAnonKey: string,
  memberIds: string[],
): { url: string; method: "POST"; headers: Record<string, string>; body: string } | null {
  const cleanIds = Array.from(new Set(memberIds.map((id) => id.trim()).filter(Boolean)));
  if (cleanIds.length === 0) return null;

  const baseUrl = sanitizeBaseUrl(supabaseUrl);
  if (!baseUrl || baseUrl.includes("placeholder.supabase.co")) return null;

  const body =
    cleanIds.length === 1
      ? JSON.stringify({ memberId: cleanIds[0] })
      : JSON.stringify({ memberIds: cleanIds });

  return {
    url: `${baseUrl}/functions/v1/send-inviter-email`,
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: supabaseAnonKey,
      Authorization: `Bearer ${supabaseAnonKey}`,
    },
    body,
  };
}

export function createSyncBatchId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `batch-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

