import { describe, expect, it } from "vitest";
import {
  findDuplicateAttendees,
  hasDuplicateAttendeeContact,
  normalizeAttendeeName,
  normalizeAttendeePhone,
} from "@/utils/attendeeDuplicates";

describe("attendee duplicate detection", () => {
  it("normalizes names and Ghanaian/international phone formats", () => {
    expect(normalizeAttendeeName("  John   Doe ")).toBe("john doe");
    expect(normalizeAttendeePhone("+233 24 123 4567")).toBe("0241234567");
    expect(normalizeAttendeePhone("024-123-4567")).toBe("0241234567");
  });

  it("identifies duplicates by name and contact and keeps the confirmed/earliest record", () => {
    const rows = [
      { id: "2", full_name: "Ama Mensah", phone: "0241112222", church_id: "c1", confirmed: false, created_at: "2026-11-01T10:00:00Z" },
      { id: "1", full_name: "  ama   mensah ", phone: "+233241112222", church_id: "c1", confirmed: true, created_at: "2026-11-02T10:00:00Z" },
      { id: "3", full_name: "Kojo Boateng", phone: "0559998888", church_id: "c1", confirmed: false, created_at: "2026-11-01T10:00:00Z" },
    ];

    const groups = findDuplicateAttendees(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].reason).toBe("Name & Contact");
    expect(groups[0].keep.id).toBe("1");
    expect(groups[0].duplicates.map((d) => d.id)).toEqual(["2"]);
  });

  it("identifies same-contact duplicates even when name spelling differs", () => {
    const rows = [
      { id: "1", full_name: "Kwame Nkrumah", phone: "0200001111", church_id: "c1", confirmed: false, created_at: "2026-11-01T08:00:00Z" },
      { id: "2", full_name: "Kwame N.", phone: "0200001111", church_id: "c1", confirmed: false, created_at: "2026-11-01T09:00:00Z" },
    ];

    const groups = findDuplicateAttendees(rows);
    expect(groups).toHaveLength(1);
    expect(groups[0].reason).toBe("Same Contact");
    expect(groups[0].keep.id).toBe("1");
    expect(groups[0].duplicates.map((d) => d.id)).toEqual(["2"]);
  });

  it("checks whether a phone contact already exists", () => {
    const rows = [{ phone: "+233 24 555 6666" }];
    expect(hasDuplicateAttendeeContact(rows, "0245556666")).toBe(true);
    expect(hasDuplicateAttendeeContact(rows, "0240000000")).toBe(false);
  });
});
