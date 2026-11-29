import test from "node:test";
import assert from "node:assert/strict";
import {
  getQueryKeysForSyncedFormTypes,
  getQueryKeysForTable,
  REALTIME_WATCHED_TABLES,
} from "./realtimeSync";

test("maps database table updates to all affected React Query keys", () => {
  assert.deepEqual(getQueryKeysForTable("testimonials"), [
    ["live-testimonials"],
    ["live-testimonies-grid"],
  ]);
  assert.deepEqual(getQueryKeysForTable("members"), [
    ["all-attendees"],
    ["attendees"],
    ["all-churches"],
  ]);
  assert.deepEqual(getQueryKeysForTable("shop_products"), [
    ["shop-products-public"],
    ["admin-shop-products"],
  ]);
  assert.ok(REALTIME_WATCHED_TABLES.includes("prayer_wall"));
  assert.ok(REALTIME_WATCHED_TABLES.includes("live_stream_settings"));
});

test("deduplicates query keys when multiple queued form types finish syncing", () => {
  const keys = getQueryKeysForSyncedFormTypes([
    "testimony",
    "testimony",
    "prayer_wall",
    "shop_order",
  ]);
  const serialized = keys.map((k) => k.join(":"));
  assert.equal(new Set(serialized).size, serialized.length);
  assert.ok(serialized.includes("live-testimonies-grid"));
  assert.ok(serialized.includes("prayer-wall-requests"));
  assert.ok(serialized.includes("admin-shop-orders"));
});
