import type { PublicChurchOption, PublicInviterOption } from "./registration";

const CHURCHES_CACHE_KEY = "ksw_public_churches_cache_v1";
const INVITERS_CACHE_KEY = "ksw_public_inviters_cache_v1";

function safeReadStorage<T>(key: string): T[] {
  if (typeof window === "undefined" || !window.localStorage) {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function safeWriteStorage<T>(key: string, items: T[]): void {
  if (typeof window === "undefined" || !window.localStorage) {
    return;
  }
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function getCachedPublicChurches(): PublicChurchOption[] {
  return safeReadStorage<PublicChurchOption>(CHURCHES_CACHE_KEY);
}

export function saveCachedPublicChurches(churches: PublicChurchOption[]): void {
  if (!Array.isArray(churches)) return;
  const cleaned = churches
    .filter((c) => Boolean(c?.id && c?.name))
    .map((c) => ({
      id: String(c.id),
      name: String(c.name),
      is_external: Boolean(c.is_external),
    }));
  safeWriteStorage(CHURCHES_CACHE_KEY, cleaned);
}

export function getCachedPublicInviters(): PublicInviterOption[] {
  return safeReadStorage<PublicInviterOption>(INVITERS_CACHE_KEY);
}

export function saveCachedPublicInviters(inviters: PublicInviterOption[]): void {
  if (!Array.isArray(inviters)) return;
  const cleaned = inviters
    .filter((i) => Boolean(i?.id && i?.full_name))
    .map((i) => ({
      id: String(i.id),
      full_name: String(i.full_name),
      church_id: i.church_id ? String(i.church_id) : null,
      church_name: i.church_name ? String(i.church_name) : null,
    }));
  safeWriteStorage(INVITERS_CACHE_KEY, cleaned);
}

export interface DirectoryRpcRange {
  from: number;
  to: number;
}

export type DirectoryRpcCaller = (
  fnName: "list_public_churches" | "list_public_inviters",
  range?: DirectoryRpcRange,
) => Promise<{ data: unknown; error: unknown; count?: number | null }>;

export function createSupabaseDirectoryCaller(client: {
  rpc: (
    fn: string,
    args?: Record<string, unknown>,
    options?: { count?: "exact" | "planned" | "estimated" },
  ) => { range?: (from: number, to: number) => Promise<{ data: unknown; error: unknown; count?: number | null }> } & PromiseLike<{ data: unknown; error: unknown; count?: number | null }>;
  from?: (table: string) => any;
}): DirectoryRpcCaller {
  return async (fnName, range) => {
    const query = client.rpc(fnName, undefined, { count: "exact" });
    const res =
      range && typeof query?.range === "function"
        ? await query.range(range.from, range.to)
        : await query;

    if (res?.error && fnName === "list_public_churches" && typeof client.from === "function") {
      const code = typeof (res.error as any)?.code === "string" ? (res.error as any).code : "";
      const msg = typeof (res.error as any)?.message === "string" ? (res.error as any).message : "";
      if (code === "PGRST202" || code === "42883" || /could not find|does not exist|404/i.test(msg)) {
        let fallbackQuery = client
          .from("churches")
          .select("id, name, is_external", { count: "exact" })
          .order("name");
        if (range && typeof fallbackQuery?.range === "function") {
          fallbackQuery = fallbackQuery.range(range.from, range.to);
        }
        const fallbackRes = await fallbackQuery;
        const fbCode = typeof (fallbackRes?.error as any)?.code === "string" ? (fallbackRes.error as any).code : "";
        const fbMsg = typeof (fallbackRes?.error as any)?.message === "string" ? (fallbackRes.error as any).message : "";
        if (fallbackRes?.error && (fbCode === "42703" || /is_external/i.test(fbMsg))) {
          let basicQuery = client
            .from("churches")
            .select("id, name", { count: "exact" })
            .order("name");
          if (range && typeof basicQuery?.range === "function") {
            basicQuery = basicQuery.range(range.from, range.to);
          }
          return await basicQuery;
        }
        return fallbackRes;
      }
    }

    return res;
  };
}

async function fetchAllDirectoryPages(
  fnName: "list_public_churches" | "list_public_inviters",
  callRpc: DirectoryRpcCaller,
): Promise<Array<Record<string, unknown>> | null> {
  const pageSize = 1000;
  const maxTotalRows = 100_000;
  const collected: Array<Record<string, unknown>> = [];
  const seenIds = new Set<string>();
  let from = 0;

  while (collected.length < maxTotalRows) {
    const to = from + pageSize - 1;
    const { data, error, count } = await callRpc(fnName, { from, to });
    if (error) throw error;
    if (!Array.isArray(data)) {
      return collected.length > 0 ? collected : null;
    }

    const validRows = data.filter(
      (item): item is Record<string, unknown> => Boolean(item && typeof item === "object"),
    );
    if (validRows.length === 0) {
      break;
    }

    let addedThisPage = 0;
    for (const row of validRows) {
      const id = String(row.id ?? "").trim();
      if (id) {
        if (seenIds.has(id)) continue;
        seenIds.add(id);
      }
      collected.push(row);
      addedThisPage += 1;
    }

    if (addedThisPage === 0) {
      break;
    }

    from += validRows.length;

    if (typeof count === "number" && Number.isFinite(count)) {
      if (collected.length >= count) {
        break;
      }
      continue;
    }

    // Without exact count, stop unless the server returned a typical PostgREST max_rows boundary
    if (validRows.length < 50) {
      break;
    }
    if (callRpc.length < 2) {
      break;
    }
  }

  return collected;
}

export async function fetchPublicChurchesWithCache(
  callRpc: DirectoryRpcCaller,
): Promise<PublicChurchOption[]> {
  try {
    const data = await fetchAllDirectoryPages("list_public_churches", callRpc);
    if (Array.isArray(data)) {
      const normalized: PublicChurchOption[] = data
        .map((c) => ({
          id: String(c.id ?? ""),
          name: String(c.name ?? ""),
          is_external: Boolean(c.is_external),
        }))
        .filter((c) => Boolean(c.id && c.name));
      saveCachedPublicChurches(normalized);
      return normalized;
    }
  } catch {
    // Offline or transient RPC error: fall back to cached churches
  }
  return getCachedPublicChurches();
}

export async function fetchPublicInvitersWithCache(
  callRpc: DirectoryRpcCaller,
): Promise<PublicInviterOption[]> {
  try {
    const data = await fetchAllDirectoryPages("list_public_inviters", callRpc);
    if (Array.isArray(data)) {
      const normalized: PublicInviterOption[] = data
        .map((i) => ({
          id: String(i.id ?? ""),
          full_name: String(i.full_name ?? ""),
          church_id: i.church_id ? String(i.church_id) : null,
          church_name: i.church_name ? String(i.church_name) : null,
        }))
        .filter((i) => Boolean(i.id && i.full_name));
      saveCachedPublicInviters(normalized);
      return normalized;
    }
  } catch {
    // Offline or transient RPC error: fall back to cached inviters
  }
  return getCachedPublicInviters();
}
