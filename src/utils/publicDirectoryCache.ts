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

export type DirectoryRpcCaller = (
  fnName: "list_public_churches" | "list_public_inviters",
) => Promise<{ data: unknown; error: unknown }>;

export async function fetchPublicChurchesWithCache(
  callRpc: DirectoryRpcCaller,
): Promise<PublicChurchOption[]> {
  try {
    const { data, error } = await callRpc("list_public_churches");
    if (error) throw error;
    if (Array.isArray(data)) {
      const normalized: PublicChurchOption[] = data
        .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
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
    const { data, error } = await callRpc("list_public_inviters");
    if (error) throw error;
    if (Array.isArray(data)) {
      const normalized: PublicInviterOption[] = data
        .filter((i): i is Record<string, unknown> => Boolean(i && typeof i === "object"))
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
