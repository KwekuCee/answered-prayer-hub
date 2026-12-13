import { describe, expect, it } from "vitest";
import { summarizeOnlineAttendance, type OnlineRegistrantRecord, type LivePlatformParticipantRecord } from "@/utils/onlineAttendance";
const registration = (overrides: Partial<OnlineRegistrantRecord> = {}): OnlineRegistrantRecord => ({
  id: "reg1", program_id: "program1", full_name: "Grace", email: "grace@example.com", phone: "0240000000",
  residential_address: "Accra", social_platform: "YouTube", social_handle: "@grace", access_code: "KSW4829",
  confirmed: true, attended: true, connected_platform: "YouTube", created_at: "2026-12-13T10:00:00Z", ...overrides,
});
const participant = (overrides: Partial<LivePlatformParticipantRecord> = {}): LivePlatformParticipantRecord => ({
  id: "p1", program_id: "program1", viewer_key: "viewer1", platform: "YouTube", source_type: "platform_link", ...overrides,
});
describe("Live dashboard attendance totals", () => {
  it("counts this website only from attendees using special codes, including shared links", () => {
    const summary = summarizeOnlineAttendance([registration()], [participant({ platform: "Website" })]);
    expect(summary.platformBreakdown.find(p => p.platform === "Website")?.connectedCount).toBe(1);
    expect(summary.platformBreakdown.find(p => p.platform === "YouTube")?.connectedCount).toBe(0);
    expect(summary.totalStreamParticipants).toBe(1);
  });
  it("does not count issued but unused special codes", () => {
    expect(summarizeOnlineAttendance([registration({ attended: false })], []).totalAttended).toBe(0);
  });
  it("does not inflate attendance when the same special code is used more than once", () => {
    const summary = summarizeOnlineAttendance([registration(), registration({ id: "reg2" })], [
      participant({ online_registrant_id: "reg1", access_code: "KSW4829", source_type: "stream_code" }),
      participant({ id: "p2", viewer_key: "viewer2", online_registrant_id: "reg1", access_code: "KSW4829" }),
    ]);
    expect(summary.totalAttended).toBe(1);
    expect(summary.totalStreamParticipants).toBe(1);
  });
  it("totals external platform check-ins without counting a repeated viewer twice", () => {
    const summary = summarizeOnlineAttendance([registration()], [participant(), participant({ id: "p2" }), participant({ id: "p3", viewer_key: "viewer3", platform: "Facebook" })]);
    expect(summary.totalStreamParticipants).toBe(3);
    expect(summary.platformBreakdown.find(p => p.platform === "Facebook")?.connectedCount).toBe(1);
    expect(summary.platformBreakdown.find(p => p.platform === "YouTube")?.connectedCount).toBe(1);
  });
  it("rejects claimed code attendance without an authoritative attended registration", () => {
    expect(summarizeOnlineAttendance([], [participant({ platform: "Website", access_code: "KSW4829", source_type: "stream_code" })]).totalStreamParticipants).toBe(0);
  });
});
