export const SELF_INVITE_VALUE = "self";
export const SELF_INVITE_LABEL = "Self-Invite";

export interface PublicChurchOption {
  id: string;
  name: string;
  is_external?: boolean;
}

export interface PublicInviterOption {
  id: string;
  full_name: string;
  church_id: string | null;
  church_name?: string | null;
}

export function isSelfInviteSelection(inviterOrValue: string): boolean {
  return inviterOrValue === SELF_INVITE_VALUE;
}

export function formatInvitedByLabel(inviterName?: string | null): string {
  const cleaned = typeof inviterName === "string" ? inviterName.trim() : "";
  return cleaned || SELF_INVITE_LABEL;
}

export function buildChurchOptions(
  churches: PublicChurchOption[],
  inviters: PublicInviterOption[],
): PublicChurchOption[] {
  const byId = new Map<string, PublicChurchOption>();

  for (const church of churches || []) {
    if (!church?.id || !church?.name) continue;
    byId.set(church.id, {
      id: church.id,
      name: church.name.trim(),
      is_external: Boolean(church.is_external),
    });
  }

  for (const inviter of inviters || []) {
    if (inviter?.church_id && inviter?.church_name && !byId.has(inviter.church_id)) {
      byId.set(inviter.church_id, {
        id: inviter.church_id,
        name: inviter.church_name.trim(),
        is_external: false,
      });
    }
  }

  return Array.from(byId.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export function filterInvitersByChurch(
  inviters: PublicInviterOption[],
  churchId: string,
): PublicInviterOption[] {
  if (!churchId || churchId === SELF_INVITE_VALUE) {
    return [];
  }
  return (inviters || []).filter((inv) => inv.church_id === churchId);
}

export type MemberRegistrationTargetResult =
  | { ok: false; error: string }
  | { ok: true; isSelfInvite: boolean; churchId: string; inviterId: string | null };

export function resolveMemberRegistrationTarget(
  churchId: string,
  inviterId: string,
): MemberRegistrationTargetResult {
  if (!churchId || churchId === SELF_INVITE_VALUE) {
    return {
      ok: false,
      error: "Please select your church.",
    };
  }

  if (!inviterId) {
    return {
      ok: false,
      error: "Please select who invited you or choose Self-Invite.",
    };
  }

  if (isSelfInviteSelection(inviterId)) {
    return {
      ok: true,
      isSelfInvite: true,
      churchId,
      inviterId: null,
    };
  }

  return {
    ok: true,
    isSelfInvite: false,
    churchId,
    inviterId,
  };
}

export function formatMemberRegistrationError(err: unknown): string {
  const message =
    err && typeof err === "object" && "message" in err && typeof (err as { message?: unknown }).message === "string"
      ? (err as { message: string }).message.trim()
      : typeof err === "string"
        ? err.trim()
        : "";

  if (!message) {
    return "Registration failed. Please try again.";
  }

  if (message.includes("members_category_check")) {
    return "Database registration schema needs the latest category update. Please run supabase/migrations/20261127000000_fix_members_category_check.sql (or my_all.sql) in Supabase SQL Editor.";
  }

  return message;
}
