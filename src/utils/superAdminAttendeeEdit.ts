export interface ChurchInviterOption {
  id: string;
  full_name: string;
  church_id: string;
}

export interface AttendeeEditDraft {
  id?: string;
  full_name: string;
  phone: string;
  email?: string | null;
  occupation?: string | null;
  location?: string | null;
  date_of_birth?: string | null;
  church_id: string;
  inviter_id?: string | null;
}

export interface AttendeeUpdatePayload {
  full_name: string;
  phone: string;
  email: string | null;
  occupation: string | null;
  location: string | null;
  date_of_birth: string | null;
  church_id: string;
  inviter_id: string | null;
}

export type AttendeePayloadResult =
  | { ok: true; payload: AttendeeUpdatePayload }
  | { ok: false; error: string };

export interface SavedAttendeeRow {
  id: string;
  church_id: string;
  inviter_id: string | null;
}

export function filterChurchInviters<T extends ChurchInviterOption>(
  inviters: readonly T[],
  churchId: string | null | undefined,
): T[] {
  if (!churchId) return [];
  return inviters
    .filter((inv) => inv.church_id === churchId)
    .slice()
    .sort((a, b) => a.full_name.localeCompare(b.full_name, undefined, { sensitivity: "base" }));
}

export function resolveAttendeeChurchChange<T extends { church_id: string; inviter_id?: string | null }>(
  current: T,
  nextChurchId: string,
  inviters: readonly ChurchInviterOption[],
): T {
  const currentInviterId = current.inviter_id;
  if (!currentInviterId || currentInviterId === "none") {
    return {
      ...current,
      church_id: nextChurchId,
      inviter_id: "none",
    };
  }

  const inviterBelongsToNextChurch = inviters.some(
    (inv) => inv.id === currentInviterId && inv.church_id === nextChurchId,
  );

  return {
    ...current,
    church_id: nextChurchId,
    inviter_id: inviterBelongsToNextChurch ? currentInviterId : "none",
  };
}

export function buildAttendeeUpdatePayload(
  draft: AttendeeEditDraft,
  inviters: readonly ChurchInviterOption[],
  todayIso: string = new Date().toISOString().slice(0, 10),
): AttendeePayloadResult {
  const fullName = draft.full_name?.trim() || "";
  if (!fullName) {
    return { ok: false, error: "Full name is required." };
  }

  const phone = draft.phone?.trim() || "";
  if (!phone) {
    return { ok: false, error: "Phone number is required." };
  }

  const churchId = draft.church_id?.trim() || "";
  if (!churchId) {
    return { ok: false, error: "Please select a church center." };
  }

  const rawInviterId = draft.inviter_id?.trim() || "";
  const inviterId = !rawInviterId || rawInviterId === "none" ? null : rawInviterId;

  if (inviterId !== null) {
    const matchingInviter = inviters.find((inv) => inv.id === inviterId);
    if (!matchingInviter || matchingInviter.church_id !== churchId) {
      return {
        ok: false,
        error: "Selected inviter must belong to the chosen church center.",
      };
    }
  }

  const dob = draft.date_of_birth?.trim() || "";
  if (dob && dob > todayIso) {
    return {
      ok: false,
      error: "Date of birth cannot be in the future.",
    };
  }

  const trimOptional = (val: string | null | undefined): string | null => {
    const trimmed = val?.trim() || "";
    return trimmed ? trimmed : null;
  };

  return {
    ok: true,
    payload: {
      full_name: fullName,
      phone,
      email: trimOptional(draft.email),
      occupation: trimOptional(draft.occupation),
      location: trimOptional(draft.location),
      date_of_birth: dob || null,
      church_id: churchId,
      inviter_id: inviterId,
    },
  };
}

export function verifyAttendeeUpdateResult(
  savedRow: SavedAttendeeRow | null | undefined,
  expectedId: string,
  expectedChurchId: string,
  expectedInviterId: string | null,
): { ok: true; row: SavedAttendeeRow } | { ok: false; error: string } {
  if (!savedRow || savedRow.id !== expectedId) {
    return {
      ok: false,
      error: "Attendee update was not persisted. Please check your permissions and try again.",
    };
  }

  if (savedRow.church_id !== expectedChurchId || (savedRow.inviter_id ?? null) !== expectedInviterId) {
    return {
      ok: false,
      error: "Saved church or inviter assignment did not match the requested values.",
    };
  }

  return { ok: true, row: savedRow };
}
