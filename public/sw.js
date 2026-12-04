// One-release cleanup for the previous app-shell worker; leaves messaging caches alone.
const legacyAppCaches = new Set(["ksw-public-directory-cache", "ksw-dev-navigation-cache", "supabase-api-offline-cache", "ksw-static-assets-cache", "google-fonts-cache", "gstatic-fonts-cache", "worship-audio-cache"]);
function isWorkboxCacheForThisRegistration(name) {
  const hasWorkboxBucket = /(^|-)precache-v\d+-|(^|-)runtime-|(^|-)googleAnalytics-/.test(name);
  return hasWorkboxBucket && name.endsWith(self.registration.scope);
}
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil((async () => {
  try {
    const names = await caches.keys();
    await Promise.allSettled(names.filter(name => legacyAppCaches.has(name) || isWorkboxCacheForThisRegistration(name)).map(name => caches.delete(name)));
    await self.clients.claim();
    const windows = await self.clients.matchAll({ type: "window" });
    await Promise.allSettled(windows.map(client => client.navigate(client.url)));
  } finally { await self.registration.unregister(); }
})()));
