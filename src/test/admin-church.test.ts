import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const single = vi.fn();
  const select = vi.fn(() => ({ single }));
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const upsert = vi.fn(() => ({ select }));
  const from = vi.fn(() => ({ update, upsert }));
  const rpc = vi.fn();
  return { single, select, eq, update, upsert, from, rpc };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mocks.from(...(args as [])),
    rpc: (...args: unknown[]) => mocks.rpc(...(args as [])),
  },
}));

import { assignAdminChurch, assignChurchAdminRole, assignOwnChurch } from "@/lib/admin-church";

describe("administrator church assignment", () => {
  beforeEach(() => vi.clearAllMocks());

  it("updates only the selected profile's church and confirms the saved value", async () => {
    mocks.single.mockResolvedValue({ data: { id: "admin-profile", church_id: "church-2" }, error: null });
    await expect(assignAdminChurch("admin-profile", "church-2")).resolves.toEqual({ id: "admin-profile", church_id: "church-2" });
    expect(mocks.from).toHaveBeenCalledWith("profiles");
    expect(mocks.update).toHaveBeenCalledWith({ church_id: "church-2" });
    expect(mocks.eq).toHaveBeenCalledWith("id", "admin-profile");
  });

  it("requires a selected church before writing", async () => {
    await expect(assignAdminChurch("admin-profile", "")).rejects.toThrow();
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("reports permission failures instead of pretending the assignment succeeded", async () => {
    mocks.single.mockResolvedValue({ data: null, error: new Error("Permission denied") });
    await expect(assignAdminChurch("admin-profile", "church-2")).rejects.toThrow("Permission denied");
  });

  it("rejects a write that returns no updated profile", async () => {
    mocks.single.mockResolvedValue({ data: null, error: null });
    await expect(assignAdminChurch("admin-profile", "church-2")).rejects.toThrow("not saved");
  });

  it("allows a church admin to assign their own initial church via RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: [{ id: "admin-profile", church_id: "church-1" }], error: null });
    await expect(assignOwnChurch("church-1")).resolves.toEqual({ id: "admin-profile", church_id: "church-1" });
    expect(mocks.rpc).toHaveBeenCalledWith("assign_own_church", { p_church_id: "church-1" });
  });

  it("allows a super admin to assign the church_admin role to an administrator", async () => {
    mocks.single.mockResolvedValue({ data: { user_id: "user-1", role: "church_admin" }, error: null });
    await expect(assignChurchAdminRole("user-1")).resolves.toEqual({ user_id: "user-1", role: "church_admin" });
    expect(mocks.from).toHaveBeenCalledWith("user_roles");
    expect(mocks.upsert).toHaveBeenCalledWith({ user_id: "user-1", role: "church_admin" }, { onConflict: "user_id,role" });
  });
});