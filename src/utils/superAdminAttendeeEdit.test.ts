import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAttendeeUpdatePayload,
  filterChurchInviters,
  resolveAttendeeChurchChange,
  verifyAttendeeUpdateResult,
  type ChurchInviterOption,
} from "./superAdminAttendeeEdit.ts";

const sampleInviters: ChurchInviterOption[] = [
  { id: "inv-1", full_name: "Zelda Mensah", church_id: "church-a" },
  { id: "inv-2", full_name: "Aaron Boateng", church_id: "church-a" },
  { id: "inv-3", full_name: "Grace Owusu", church_id: "church-b" },
];

test("filterChurchInviters returns only inviters belonging to the selected church, sorted alphabetically", () => {
  const result = filterChurchInviters(sampleInviters, "church-a");
  assert.deepEqual(
    result.map((inv) => inv.id),
    ["inv-2", "inv-1"],
  );
  assert.deepEqual(filterChurchInviters(sampleInviters, ""), []);
  assert.deepEqual(filterChurchInviters(sampleInviters, null), []);
});

test("resolveAttendeeChurchChange resets inviter to 'none' when switching to another church", () => {
  const updated = resolveAttendeeChurchChange(
    { church_id: "church-a", inviter_id: "inv-1", full_name: "Kwame" },
    "church-b",
    sampleInviters,
  );

  assert.equal(updated.church_id, "church-b");
  assert.equal(updated.inviter_id, "none");
});

test("resolveAttendeeChurchChange keeps inviter when it belongs to the target church", () => {
  const updated = resolveAttendeeChurchChange(
    { church_id: "church-b", inviter_id: "inv-1", full_name: "Kwame" },
    "church-a",
    sampleInviters,
  );

  assert.equal(updated.church_id, "church-a");
  assert.equal(updated.inviter_id, "inv-1");
});

test("buildAttendeeUpdatePayload normalizes optional fields and allows Self-Invite ('none' -> null)", () => {
  const res = buildAttendeeUpdatePayload(
    {
      id: "att-1",
      full_name: "  Esi Agyapong  ",
      phone: " 0240001111 ",
      email: "  ",
      occupation: " Nurse ",
      location: "",
      date_of_birth: "",
      church_id: "church-b",
      inviter_id: "none",
    },
    sampleInviters,
    "2026-12-04",
  );

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.payload, {
      full_name: "Esi Agyapong",
      phone: "0240001111",
      email: null,
      occupation: "Nurse",
      location: null,
      date_of_birth: null,
      church_id: "church-b",
      inviter_id: null,
    });
  }
});

test("buildAttendeeUpdatePayload assigns a valid inviter from the same church", () => {
  const res = buildAttendeeUpdatePayload(
    {
      id: "att-1",
      full_name: "Kofi Appiah",
      phone: "0551234567",
      church_id: "church-b",
      inviter_id: "inv-3",
    },
    sampleInviters,
    "2026-12-04",
  );

  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.payload.church_id, "church-b");
    assert.equal(res.payload.inviter_id, "inv-3");
  }
});

test("buildAttendeeUpdatePayload rejects cross-church inviter assignment matching DB constraint", () => {
  const res = buildAttendeeUpdatePayload(
    {
      id: "att-1",
      full_name: "Kofi Appiah",
      phone: "0551234567",
      church_id: "church-b",
      inviter_id: "inv-1",
    },
    sampleInviters,
    "2026-12-04",
  );

  assert.equal(res.ok, false);
  if (!res.ok) {
    assert.match(res.error, /belong to the chosen church/i);
  }
});

test("buildAttendeeUpdatePayload rejects missing name, phone, church, or future date of birth", () => {
  assert.equal(
    buildAttendeeUpdatePayload(
      { full_name: "  ", phone: "024", church_id: "church-a", inviter_id: "none" },
      sampleInviters,
    ).ok,
    false,
  );
  assert.equal(
    buildAttendeeUpdatePayload(
      { full_name: "John", phone: "", church_id: "church-a", inviter_id: "none" },
      sampleInviters,
    ).ok,
    false,
  );
  assert.equal(
    buildAttendeeUpdatePayload(
      { full_name: "John", phone: "024", church_id: "", inviter_id: "none" },
      sampleInviters,
    ).ok,
    false,
  );
  assert.equal(
    buildAttendeeUpdatePayload(
      {
        full_name: "John",
        phone: "024",
        church_id: "church-a",
        inviter_id: "none",
        date_of_birth: "2099-01-01",
      },
      sampleInviters,
      "2026-12-04",
    ).ok,
    false,
  );
});

test("verifyAttendeeUpdateResult requires a returned row matching requested church and inviter", () => {
  assert.equal(verifyAttendeeUpdateResult(null, "att-1", "church-b", "inv-3").ok, false);
  assert.equal(
    verifyAttendeeUpdateResult(
      { id: "att-1", church_id: "church-a", inviter_id: "inv-3" },
      "att-1",
      "church-b",
      "inv-3",
    ).ok,
    false,
  );
  assert.equal(
    verifyAttendeeUpdateResult(
      { id: "att-1", church_id: "church-b", inviter_id: null },
      "att-1",
      "church-b",
      "inv-3",
    ).ok,
    false,
  );
  assert.equal(
    verifyAttendeeUpdateResult(
      { id: "att-1", church_id: "church-b", inviter_id: "inv-3" },
      "att-1",
      "church-b",
      "inv-3",
    ).ok,
    true,
  );
});
