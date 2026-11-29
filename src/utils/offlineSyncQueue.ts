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
