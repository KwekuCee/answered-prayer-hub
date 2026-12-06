import assert from "node:assert/strict";
import test from "node:test";
import {
  ATTENDEE_SELF_INVITE_FILTER,
  buildLiveInviterCounts,
  enrichInvitersWithLiveCounts,
  filterChurchAttendees,
  filterIdsToConfirm,
  filterIdsToUnconfirm,
  getAttendeesForInviter,
  partitionAttendeeIdsByConfirmation,
} from "./churchAdminFilters";

const sampleAttendees = [
  { id: "m1", full_name: "Ama Boateng", phone: "0241111111", confirmed: true, inviter_id: "inv-1", inviters: { full_name: "Deacon John" } },
  { id: "m2", full_name: "Kojo Mensah", phone: "0242222222", confirmed: false, inviter_id: "inv-1", inviters: { full_name: "Deacon John" } },
  { id: "m3", full_name: "Abena Osei", phone: "0243333333", confirmed: false, inviter_id: "inv-2", inviters: { full_name: "Sister Mary" } },
  { id: "m4", full_name: "Kwesi Appiah", phone: "0244444444", confirmed: true, inviter_id: null, inviters: null },
];

test("filterChurchAttendees filters by confirmation status and inviter cleanly", () => {
  const confirmedOnly = filterChurchAttendees(sampleAttendees, {
    searchTerm: "",
    statusFilter: "confirmed",
    inviterFilter: "all",
  });
  assert.deepEqual(confirmedOnly.map((a) => a.id), ["m1", "m4"]);

  const unconfirmedOnly = filterChurchAttendees(sampleAttendees, {
    searchTerm: "",
    statusFilter: "pending",
    inviterFilter: "all",
  });
  assert.deepEqual(unconfirmedOnly.map((a) => a.id), ["m2", "m3"]);

  const selfInviteOnly = filterChurchAttendees(sampleAttendees, {
    searchTerm: "",
    statusFilter: "all",
    inviterFilter: ATTENDEE_SELF_INVITE_FILTER,
  });
  assert.deepEqual(selfInviteOnly.map((a) => a.id), ["m4"]);

  const johnPending = filterChurchAttendees(sampleAttendees, {
    searchTerm: "",
    statusFilter: "pending",
    inviterFilter: "inv-1",
  });
  assert.deepEqual(johnPending.map((a) => a.id), ["m2"]);
});

test("getAttendeesForInviter supports drill-down view with search and status", () => {
  const allJohn = getAttendeesForInviter(sampleAttendees, "inv-1");
  assert.deepEqual(allJohn.map((a) => a.id), ["m1", "m2"]);

  const searchKojo = getAttendeesForInviter(sampleAttendees, "inv-1", { searchTerm: "kojo" });
  assert.deepEqual(searchKojo.map((a) => a.id), ["m2"]);
});

test("buildLiveInviterCounts handles over 150 attendees without capping", () => {
  const manyAttendees = Array.from({ length: 240 }, (_, i) => ({
    id: `m-${i}`,
    full_name: `Attendee ${i}`,
    confirmed: i % 2 === 0,
    inviter_id: "inv-1",
  }));
  const inviterRows = [{ id: "inv-1", full_name: "Deacon John", invite_count: 150, confirmed_count: 10 }];
  const counts = buildLiveInviterCounts(inviterRows, manyAttendees);
  assert.deepEqual(counts.get("inv-1"), { total: 240, confirmed: 120, pending: 120 });

  const enriched = enrichInvitersWithLiveCounts(inviterRows, counts);
  assert.equal(enriched[0].invite_count, 240);
  assert.equal(enriched[0].confirmed_count, 120);
});

test("confirm and unconfirm ID helpers accurately partition attendee selections", () => {
  assert.deepEqual(filterIdsToConfirm(sampleAttendees), ["m2", "m3"]);
  assert.deepEqual(filterIdsToUnconfirm(sampleAttendees), ["m1", "m4"]);

  assert.deepEqual(partitionAttendeeIdsByConfirmation(sampleAttendees, []), {
    confirmableIds: [],
    unconfirmableIds: [],
  });

  assert.deepEqual(
    partitionAttendeeIdsByConfirmation(sampleAttendees, ["m1", "m2", "m4", "missing"]),
    {
      confirmableIds: ["m2"],
      unconfirmableIds: ["m1", "m4"],
    },
  );
});

