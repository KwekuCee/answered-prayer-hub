/// <reference lib="webworker" />
import { BackgroundSyncPlugin } from "workbox-background-sync";
import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import {
  CacheFirst,
  NetworkFirst,
  NetworkOnly,
  StaleWhileRevalidate,
} from "workbox-strategies";
import {
  KSW_SYNC_CHANNEL,
  KSW_SYNC_TAG,
  replayQueuedSubmissions,
} from "./utils/offlineSyncDb";
import {
  classifySupabaseRequest,
  isSupabaseHostname,
} from "./utils/offlineSyncQueue";

interface SwClient {
  postMessage(message: unknown): void;
}

interface SwClients {
  claim(): Promise<void>;
  matchAll(options?: { type?: string; includeUncontrolled?: boolean }): Promise<SwClient[]>;
}

interface SwSyncEvent extends Event {
  readonly tag: string;
  waitUntil(promise: Promise<unknown>): void;
}

interface SwScope extends ServiceWorkerGlobalScope {
  clients: Clients;
  __WB_MANIFEST: Array<{ url: string; revision?: string | null }>;
}

const swSelf = self as unknown as SwScope;
const PUBLIC_DIRECTORY_CACHE_NAME = "ksw-public-directory-cache";

cleanupOutdatedCaches();
const manifestEntries = self.__WB_MANIFEST;
const precacheEntries = Array.isArray(manifestEntries) ? manifestEntries : [];
precacheAndRoute(precacheEntries);

// Claim active clients on initial activation so offline registration & Background Sync
// work immediately on first visit without waiting for a second page load.
swSelf.addEventListener("activate", (event: ExtendableEvent) => {
  event.waitUntil(swSelf.clients.claim());
});

async function broadcastSyncResult(payload: {
  type: "KSW_SYNC_COMPLETED" | "KSW_QUEUE_UPDATED";
  batchId?: string;
  syncedCount?: number;
  syncedFormTypes?: string[];
  syncedLabels?: string[];
  droppedCount?: number;
  remainingCount?: number;
}) {
  try {
    const windowClients = await swSelf.clients.matchAll({
      type: "window",
      includeUncontrolled: true,
    });
    for (const client of windowClients) {
      client.postMessage(payload);
    }
  } catch {
    // Ignore client messaging errors
  }

  try {
    if (typeof BroadcastChannel !== "undefined") {
      const ch = new BroadcastChannel(KSW_SYNC_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // Ignore BroadcastChannel errors
  }
}

async function flushQueuedSubmissionsFromSW(): Promise<void> {
  const summary = await replayQueuedSubmissions(fetch);
  if (summary.syncedIds.length > 0 || summary.droppedIds.length > 0) {
    await broadcastSyncResult({
      type: "KSW_SYNC_COMPLETED",
      batchId: summary.batchId,
      syncedCount: summary.syncedIds.length,
      syncedFormTypes: summary.syncedFormTypes,
      syncedLabels: summary.syncedLabels,
      droppedCount: summary.droppedIds.length,
      remainingCount: summary.remainingCount,
    });
  } else {
    await broadcastSyncResult({
      type: "KSW_QUEUE_UPDATED",
      batchId: summary.batchId,
      remainingCount: summary.remainingCount,
    });
  }
}

// Background Sync API event: wakes Service Worker automatically when connectivity returns
// (even if the user left the /register page or closed the browser tab).
swSelf.addEventListener("sync", (event: Event) => {
  const syncEvent = event as SwSyncEvent;
  if (syncEvent.tag === KSW_SYNC_TAG) {
    syncEvent.waitUntil(flushQueuedSubmissionsFromSW());
  }
});

// Message handlers: SKIP_WAITING, CLEAR_CACHES, and KSW_TRIGGER_SYNC
swSelf.addEventListener("message", (event: ExtendableMessageEvent) => {
  if (event.data?.type === "SKIP_WAITING") {
    swSelf.skipWaiting();
  }
  if (event.data?.type === "CLEAR_CACHES") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))),
    );
  }
  if (event.data?.type === "KSW_TRIGGER_SYNC") {
    event.waitUntil(flushQueuedSubmissionsFromSW());
  }
});

// SPA App-Shell Navigation: use precached /index.html in production builds,
// and NetworkFirst fallback in Vite devOptions mode where __WB_MANIFEST is empty.
const hasPrecachedIndex = precacheEntries.some((entry) => {
  const url = typeof entry === "string" ? entry : entry.url;
  return url === "/index.html" || url === "index.html";
});

const navigationHandler = hasPrecachedIndex
  ? createHandlerBoundToURL("/index.html")
  : new NetworkFirst({
      cacheName: "ksw-dev-navigation-cache",
      networkTimeoutSeconds: 3,
      plugins: [new CacheableResponsePlugin({ statuses: [0, 200] })],
    });

registerRoute(
  new NavigationRoute(navigationHandler, {
    denylist: [
      /^\/version\.json$/,
      /^\/api\//,
      /^\/@/,
      /^\/src\//,
      /^\/node_modules\//,
    ],
  }),
);

registerRoute(({ url }) => url.pathname === "/version.json", new NetworkOnly());
registerRoute(({ url }) => url.pathname.startsWith("/api/"), new NetworkOnly());

// Read-only Supabase RPCs (list_public_churches, list_public_inviters):
// Cache Storage only accepts GET Request keys, so store successful responses under a synthetic GET key.
registerRoute(
  ({ url, request }) =>
    request.method === "POST" &&
    isSupabaseHostname(url.hostname) &&
    classifySupabaseRequest(url.pathname, request.method) === "public_read_rpc",
  async ({ request, url }) => {
    const cacheKey = new Request(`${url.origin}${url.pathname}`, { method: "GET" });
    const cache = await caches.open(PUBLIC_DIRECTORY_CACHE_NAME);

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4500);
      const networkResponse = await fetch(request.clone(), { signal: controller.signal });
      clearTimeout(timeoutId);

      if (networkResponse.ok) {
        const bodyText = await networkResponse.clone().text();
        await cache.put(
          cacheKey,
          new Response(bodyText, {
            status: 200,
            headers: { "Content-Type": "application/json; charset=utf-8" },
          }),
        );
      }
      return networkResponse;
    } catch {
      const cached = await cache.match(cacheKey);
      if (cached) {
        return cached;
      }
      throw new Error("Offline and no cached directory data available.");
    }
  },
  "POST",
);

// Submissions managed by ksw-background-sync-db + KSW_SYNC_TAG (attendee registration,
// phonebook batches, testimonies, prayers, choirs, dignitaries, shop orders) use NetworkOnly
// here so Workbox BackgroundSyncPlugin never double-queues or duplicates them.
registerRoute(
  ({ url, request }) =>
    isSupabaseHostname(url.hostname) &&
    classifySupabaseRequest(url.pathname, request.method) === "client_queue_managed",
  new NetworkOnly(),
  "POST",
);

registerRoute(
  ({ url, request }) =>
    isSupabaseHostname(url.hostname) &&
    classifySupabaseRequest(url.pathname, request.method) === "client_queue_managed",
  new NetworkOnly(),
  "PATCH",
);

// Safety-net Workbox BackgroundSyncPlugin only for other non-auth Supabase POST writes
// not already handled by ksw-background-sync-db or read RPCs.
registerRoute(
  ({ url, request }) =>
    isSupabaseHostname(url.hostname) &&
    classifySupabaseRequest(url.pathname, request.method) === "workbox_background_sync",
  new NetworkOnly({
    plugins: [
      new BackgroundSyncPlugin("supabase-form-submissions", {
        maxRetentionTime: 60 * 24 * 7,
      }),
    ],
  }),
  "POST",
);

// Supabase Auth & Edge Functions stay strictly NetworkOnly (never cached or silently queued)
registerRoute(
  ({ url, request }) =>
    isSupabaseHostname(url.hostname) &&
    classifySupabaseRequest(url.pathname, request.method) === "network_only" &&
    request.method !== "GET",
  new NetworkOnly(),
  "POST",
);

// Offline cache for public Supabase GET tables
registerRoute(
  ({ url, request }) =>
    request.method === "GET" &&
    isSupabaseHostname(url.hostname) &&
    classifySupabaseRequest(url.pathname, request.method) === "public_read_get",
  new NetworkFirst({
    cacheName: "supabase-api-offline-cache",
    networkTimeoutSeconds: 3,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 100, maxAgeSeconds: 60 * 60 * 24 * 7 }),
    ],
  }),
);

// Cache local static images & icons cleanly in both dev and production offline navigation
registerRoute(
  ({ request, url }) =>
    request.method === "GET" &&
    url.origin === swSelf.location.origin &&
    /\.(?:png|webp|jpg|jpeg|svg|ico|woff2?)$/i.test(url.pathname),
  new StaleWhileRevalidate({
    cacheName: "ksw-static-assets-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 60 * 60 * 24 * 30 }),
    ],
  }),
);

registerRoute(
  /^https:\/\/fonts\.googleapis\.com\/.*/i,
  new CacheFirst({
    cacheName: "google-fonts-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  }),
);

registerRoute(
  /^https:\/\/fonts\.gstatic\.com\/.*/i,
  new CacheFirst({
    cacheName: "gstatic-fonts-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 15, maxAgeSeconds: 60 * 60 * 24 * 365 }),
    ],
  }),
);

registerRoute(
  /^https:\/\/actions\.google\.com\/sounds\/v1\/.*/i,
  new CacheFirst({
    cacheName: "worship-audio-cache",
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30 }),
    ],
  }),
);

declare global {
  interface Window {
    __WB_MANIFEST?: Array<{ url: string; revision?: string | null }>;
  }
  interface WorkerGlobalScope {
    __WB_MANIFEST: Array<{ url: string; revision?: string | null }>;
  }
}

export {};
