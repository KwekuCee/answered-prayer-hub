import { rawSupabase } from "@/integrations/supabase/client";
import {
  createSupabaseDirectoryCaller,
  fetchPublicChurchesWithCache,
  fetchPublicInvitersWithCache,
} from "@/utils/publicDirectoryCache";

const prefetched = new Set<string>();
let directoryWarmed = false;

const ROUTE_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  "/register": () => import("@/pages/Register"),
  "/online-attendance": () => import("@/pages/Register"),
  "/register/online-attendance": () => import("@/pages/Register"),
  "/shop": () => import("@/pages/Shop"),
  "/resources": () => import("@/pages/Resources"),
  "/live": () => import("@/pages/LiveStream"),
  "/donate": () => import("@/pages/Donate"),
  "/share-testimony": () => import("@/pages/ShareTestimony"),
  "/admin": () => import("@/pages/AdminAuth"),
};

function warmPublicRegistrationDirectory(): void {
  if (directoryWarmed) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  directoryWarmed = true;
  const callRpc = createSupabaseDirectoryCaller(rawSupabase as any);
  void Promise.allSettled([
    fetchPublicChurchesWithCache(callRpc),
    fetchPublicInvitersWithCache(callRpc),
  ]);
}

export function prefetchRoute(path: string): void {
  const normalized = path.split("#")[0] || "/";
  if (normalized === "/register") {
    warmPublicRegistrationDirectory();
  }
  if (prefetched.has(normalized)) return;
  const loader = ROUTE_PREFETCHERS[normalized];
  if (!loader) return;
  prefetched.add(normalized);
  loader().catch(() => {
    prefetched.delete(normalized);
  });
}

export function scheduleIdleRoutePrefetch(): () => void {
  if (typeof window === "undefined") return () => {};
  const priorityPaths = ["/register", "/shop", "/resources", "/live", "/share-testimony"];

  const runPrefetch = () => {
    // Respect user Save-Data preferences
    const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (conn?.saveData) return;
    warmPublicRegistrationDirectory();
    priorityPaths.forEach((p, idx) => {
      window.setTimeout(() => prefetchRoute(p), idx * 180);
    });
  };

  if ("requestIdleCallback" in window) {
    const id = (
      window as Window & {
        requestIdleCallback: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback: (id: number) => void;
      }
    ).requestIdleCallback(runPrefetch, { timeout: 2500 });
    return () => {
      (
        window as Window & {
          cancelIdleCallback: (id: number) => void;
        }
      ).cancelIdleCallback(id);
    };
  }

  const timer = globalThis.setTimeout(runPrefetch, 1500);
  return () => globalThis.clearTimeout(timer);
}
