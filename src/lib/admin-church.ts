import { supabase } from "@/integrations/supabase/client";

export async function assignAdminChurch(profileId: string, churchId: string) {
  if (!profileId || !churchId) throw new Error("Select an administrator and a church.");

  const { data, error } = await supabase
    .from("profiles")
    .update({ church_id: churchId })
    .eq("id", profileId)
    .select("id, church_id")
    .single();

  if (error) throw error;
  if (!data || data.id !== profileId || data.church_id !== churchId) {
    throw new Error("The church assignment was not saved. Check your account permissions.");
  }
  return data;
}

export async function assignOwnChurch(churchId: string) {
  if (!churchId) throw new Error("Select a church.");

  const { data, error } = await (supabase as any).rpc("assign_own_church", {
    p_church_id: churchId,
  });

  if (error) throw error;
  const saved = Array.isArray(data) ? data[0] : data;
  if (!saved || saved.church_id !== churchId) {
    throw new Error("The church assignment was not saved. Check your account permissions.");
  }
  return saved as { id: string; church_id: string };
}

export async function assignChurchAdminRole(userId: string) {
  if (!userId) throw new Error("Select an administrator.");

  const { data, error } = await supabase
    .from("user_roles")
    .upsert({ user_id: userId, role: "church_admin" }, { onConflict: "user_id,role" })
    .select("user_id, role")
    .single();

  if (error) throw error;
  if (!data || data.user_id !== userId || data.role !== "church_admin") {
    throw new Error("The church admin role was not saved. Check your account permissions.");
  }
  return data;
}

export interface DeleteAdminAccountParams {
  userId: string;
  profileId: string;
  currentUserId?: string | null;
}

export async function deleteAdminAccount({
  userId,
  profileId,
  currentUserId,
}: DeleteAdminAccountParams) {
  if (!userId || !profileId) {
    throw new Error("Select an administrator to delete.");
  }
  if (currentUserId && userId === currentUserId) {
    throw new Error("You cannot delete your own active administrator account.");
  }

  const { error: rpcError } = await supabase.rpc("delete_admin_user", {
    target_user_id: userId,
  });

  if (!rpcError) {
    return { deletedUserId: userId, deletedProfileId: profileId, viaRpc: true };
  }

  const rpcMessage = rpcError.message || "";
  const isMissingRpc =
    (rpcError as { code?: string }).code === "PGRST202" ||
    /could not find the function|does not exist/i.test(rpcMessage);

  if (!isMissingRpc) {
    throw rpcError;
  }

  const { error: rolesError } = await supabase
    .from("user_roles")
    .delete()
    .eq("user_id", userId);
  if (rolesError) throw rolesError;

  const { data: deletedProfile, error: profileError } = await supabase
    .from("profiles")
    .delete()
    .eq("id", profileId)
    .select("id")
    .maybeSingle();

  if (profileError) throw profileError;
  if (!deletedProfile || deletedProfile.id !== profileId) {
    throw new Error(
      "The administrator account could not be deleted. Check your super admin permissions.",
    );
  }

  return { deletedUserId: userId, deletedProfileId: profileId, viaRpc: false };
}