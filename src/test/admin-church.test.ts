import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const single = vi.fn();
  const maybeSingle = vi.fn();
  const deleteSelect = vi.fn(() => ({ maybeSingle }));
  const deleteEq = vi.fn(() => ({ select: deleteSelect, error: null }));
  const del = vi.fn(() => ({ eq: deleteEq }));
  const select = vi.fn(() => ({ single }));
  const eq = vi.fn(() => ({ select }));
  const update = vi.fn(() => ({ eq }));
  const upsert = vi.fn(() => ({ select }));
  const from = vi.fn(() => ({ update, upsert, delete: del }));
  const rpc = vi.fn();
  return { single, maybeSingle, deleteSelect, deleteEq, del, select, eq, update, upsert, from, rpc };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (...args: unknown[]) => mocks.from(...(args as [])),
    rpc: (...args: unknown[]) => mocks.rpc(...(args as [])),
  },
}));

import {
  assignAdminChurch,
  assignChurchAdminRole,
  assignOwnChurch,
  deleteAdminAccount,
} from "@/lib/admin-church";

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

  it("blocks a super admin from deleting their own active account", async () => {
    await expect(
      deleteAdminAccount({ userId: "user-1", profileId: "prof-1", currentUserId: "user-1" }),
    ).rejects.toThrow(/cannot delete your own/i);
    expect(mocks.rpc).not.toHaveBeenCalled();
  });

  it("deletes another administrator via delete_admin_user RPC", async () => {
    mocks.rpc.mockResolvedValue({ data: true, error: null });
    await expect(
      deleteAdminAccount({ userId: "user-2", profileId: "prof-2", currentUserId: "user-1" }),
    ).resolves.toEqual({ deletedUserId: "user-2", deletedProfileId: "prof-2", viaRpc: true });
    expect(mocks.rpc).toHaveBeenCalledWith("delete_admin_user", { target_user_id: "user-2" });
  });

  it("surfaces RPC permission errors instead of falling back", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Only super admins can delete admin accounts." } });
    await expect(
      deleteAdminAccount({ userId: "user-2", profileId: "prof-2", currentUserId: "user-1" }),
    ).rejects.toThrow(/Only super admins/i);
    expect(mocks.from).not.toHaveBeenCalled();
  });

  it("falls back to removing user_roles and profiles when delete_admin_user RPC is unavailable", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    mocks.maybeSingle.mockResolvedValue({ data: { id: "prof-2" }, error: null });

    await expect(
      deleteAdminAccount({ userId: "user-2", profileId: "prof-2", currentUserId: "user-1" }),
    ).resolves.toEqual({ deletedUserId: "user-2", deletedProfileId: "prof-2", viaRpc: false });

    expect(mocks.from).toHaveBeenNthCalledWith(1, "user_roles");
    expect(mocks.from).toHaveBeenNthCalledWith(2, "profiles");
    expect(mocks.deleteEq).toHaveBeenNthCalledWith(1, "user_id", "user-2");
    expect(mocks.deleteEq).toHaveBeenNthCalledWith(2, "id", "prof-2");
  });
});