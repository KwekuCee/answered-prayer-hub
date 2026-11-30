import test from "node:test";
import assert from "node:assert/strict";
import {
  SELF_INVITE_VALUE,
  buildChurchOptions,
  filterInvitersByChurch,
  formatMemberRegistrationError,
  isSelfInviteSelection,
  resolveMemberRegistrationTarget,
} from "./registration";

test("buildChurchOptions merges public churches and any extra inviter churches sorted alphabetically", () => {
  const options = buildChurchOptions(
    [
      { id: "c-2", name: "Zion Chapel", is_external: true },
      { id: "c-1", name: "Alpha Ministry", is_external: false },
    ],
    [
      { id: "i-1", full_name: "Leader A", church_id: "c-1", church_name: "Alpha Ministry" },
      { id: "i-2", full_name: "Leader C", church_id: "c-3", church_name: "Bethel Sanctuary" },
    ],
  );

  assert.deepEqual(
    options.map((c) => c.id),
    ["c-1", "c-3", "c-2"],
  );
  assert.equal(options[2].is_external, true);
});

test("filterInvitersByChurch returns only inviters registered under the selected church", () => {
  const inviters = [
    { id: "i-1", full_name: "Pastor Mensah", church_id: "c-1", church_name: "Church A" },
    { id: "i-2", full_name: "Sister Abena", church_id: "c-2", church_name: "Church B" },
    { id: "i-3", full_name: "Elder Yaw", church_id: "c-1", church_name: "Church A" },
  ];

  assert.deepEqual(filterInvitersByChurch(inviters, ""), []);
  assert.deepEqual(filterInvitersByChurch(inviters, SELF_INVITE_VALUE), []);
  assert.deepEqual(
    filterInvitersByChurch(inviters, "c-1").map((i) => i.id),
    ["i-1", "i-3"],
  );
  assert.deepEqual(
    filterInvitersByChurch(inviters, "c-2").map((i) => i.id),
    ["i-2"],
  );
});

test("resolveMemberRegistrationTarget handles self-invite without inviter and enforces inviter for selected church", () => {
  assert.equal(isSelfInviteSelection(SELF_INVITE_VALUE), true);
  assert.equal(isSelfInviteSelection("c-1"), false);

  const missingChurch = resolveMemberRegistrationTarget("", "");
  assert.equal(missingChurch.ok, false);

  const selfResult = resolveMemberRegistrationTarget(SELF_INVITE_VALUE, "ignored-old-id");
  assert.deepEqual(selfResult, {
    ok: true,
    isSelfInvite: true,
    churchId: null,
    inviterId: null,
  });

  const missingInviter = resolveMemberRegistrationTarget("c-1", "");
  assert.equal(missingInviter.ok, false);

  const valid = resolveMemberRegistrationTarget("c-1", "i-1");
  assert.deepEqual(valid, {
    ok: true,
    isSelfInvite: false,
    churchId: "c-1",
    inviterId: "i-1",
  });
});

test("formatMemberRegistrationError clarifies members_category_check constraint failure", () => {
  const formatted = formatMemberRegistrationError({
    message: 'new row for relation "members" violates check constraint "members_category_check"',
  });
  assert.match(formatted, /20261127000000_fix_members_category_check\.sql/);
  assert.match(formatted, /my_all\.sql/);
});

test("formatMemberRegistrationError preserves regular error messages and handles empty values", () => {
  assert.equal(formatMemberRegistrationError(new Error("Name and phone are required")), "Name and phone are required");
  assert.equal(formatMemberRegistrationError(null), "Registration failed. Please try again.");
});
