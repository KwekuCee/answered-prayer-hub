import test from "node:test";
import assert from "node:assert/strict";
import {
  buildSupabaseRequestSpec,
  classifySyncHttpStatus,
  containsSensitiveCredentialFields,
  createQueuedSubmission,
  isNetworkFailureError,
} from "./offlineSyncQueue";

test("rejects credential fields from offline background sync queue", () => {
  assert.equal(containsSensitiveCredentialFields({ p_auth_code: "secret123" }), true);
  assert.equal(containsSensitiveCredentialFields({ nested: { password: "abc" } }), true);
  assert.equal(containsSensitiveCredentialFields({ author_name: "Grace", content: "Amen" }), false);

  assert.throws(() =>
    createQueuedSubmission({
      formType: "member_registration",
      label: "Invalid",
      operation: "rpc",
      target: "register_external_church",
      payload: { p_name: "Test", p_auth_code: "123456" },
      supabaseUrl: "https://example.supabase.co",
      supabaseAnonKey: "anon-key",
    }),
  );
});

test("builds REST insert, upsert, update, and RPC Supabase request specs", () => {
  const rpcItem = createQueuedSubmission({
    id: "q-1",
    formType: "member_registration",
    label: "Attendee Registration",
    operation: "rpc",
    target: "register_member",
    payload: { p_full_name: "Ama Mensah", p_phone: "0240000000" },
    supabaseUrl: "https://demo.supabase.co/",
    supabaseAnonKey: "anon-123",
  });
  const rpcSpec = buildSupabaseRequestSpec(rpcItem);
  assert.equal(rpcSpec.url, "https://demo.supabase.co/rest/v1/rpc/register_member");
  assert.equal(rpcSpec.method, "POST");
  assert.equal(rpcSpec.headers.apikey, "anon-123");
  assert.equal(rpcSpec.headers.Authorization, "Bearer anon-123");

  const insertItem = createQueuedSubmission({
    id: "q-2",
    formType: "testimony",
    label: "Testimony",
    operation: "insert",
    target: "testimonials",
    payload: { author_name: "Brother Kojo", content: "God healed me", is_approved: false },
    supabaseUrl: "https://demo.supabase.co",
    supabaseAnonKey: "anon-123",
  });
  const insertSpec = buildSupabaseRequestSpec(insertItem);
  assert.equal(insertSpec.url, "https://demo.supabase.co/rest/v1/testimonials");
  assert.equal(insertSpec.headers.Prefer, "return=minimal");

  const upsertItem = createQueuedSubmission({
    id: "q-3",
    formType: "live_participant",
    label: "Stream Check-in",
    operation: "upsert",
    target: "live_participants",
    onConflict: "viewer_key",
    payload: { viewer_key: "v-1", name: "Kofi" },
    supabaseUrl: "https://demo.supabase.co",
    supabaseAnonKey: "anon-123",
  });
  const upsertSpec = buildSupabaseRequestSpec(upsertItem);
  assert.equal(
    upsertSpec.url,
    "https://demo.supabase.co/rest/v1/live_participants?on_conflict=viewer_key",
  );
  assert.equal(upsertSpec.headers.Prefer, "resolution=merge-duplicates,return=minimal");

  const updateItem = createQueuedSubmission({
    id: "q-4",
    formType: "prayer_wall_pray",
    label: "Prayer Support",
    operation: "update",
    target: "prayer_wall",
    matchColumn: "id",
    matchValue: "pw-99",
    payload: { praying_count: 15 },
    supabaseUrl: "https://demo.supabase.co",
    supabaseAnonKey: "anon-123",
  });
  const updateSpec = buildSupabaseRequestSpec(updateItem);
  assert.equal(updateSpec.method, "PATCH");
  assert.equal(updateSpec.url, "https://demo.supabase.co/rest/v1/prayer_wall?id=eq.pw-99");
});

test("classifies HTTP sync statuses and network errors properly", () => {
  assert.equal(classifySyncHttpStatus(201, 0), "success");
  assert.equal(classifySyncHttpStatus(409, 0), "success");
  assert.equal(classifySyncHttpStatus(503, 0), "retry");
  assert.equal(classifySyncHttpStatus(429, 2), "retry");
  assert.equal(classifySyncHttpStatus(500, 11, 12), "drop_permanent");
  assert.equal(classifySyncHttpStatus(400, 0), "drop_permanent");

  assert.equal(isNetworkFailureError(new TypeError("Failed to fetch")), true);
  assert.equal(isNetworkFailureError(new Error("Request timeout")), true);
  assert.equal(isNetworkFailureError(new Error("duplicate key value violates unique constraint")), false);
});
