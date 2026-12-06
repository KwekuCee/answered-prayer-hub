import { formatInvitedByLabel } from "./registration";

export type AttendeeStatusFilter = "all" | "confirmed" | "pending";
export const ATTENDEE_SELF_INVITE_FILTER = "self_invite";

export interface FilterableAttendee {
  id: string;
  full_name: string;
  phone?: string | null;
  confirmed: boolean;
  inviter_id?: string | null;
  inviters?: { full_name?: string | null } | null;
}

export interface ChurchAdminInviterSummary {
  id: string;
  full_name: string;
  email?: string | null;
  phone?: string | null;
  invite_count?: number | null;
  confirmed_count?: number | null;
}

export interface FilterChurchAttendeesOptions {
  searchTerm: string;
  statusFilter: AttendeeStatusFilter;
  inviterFilter: string;
}

export function filterChurchAttendees<T extends FilterableAttendee>(
  attendees: readonly T[],
  options: FilterChurchAttendeesOptions,
): T[] {
  const normalizedSearch = options.searchTerm.trim().toLowerCase();
  const { statusFilter, inviterFilter } = options;

  return attendees.filter((attendee) => {
    const invitedByText = formatInvitedByLabel(attendee.inviters?.full_name).toLowerCase();
    const matchesSearch =
      !normalizedSearch ||
      attendee.full_name.toLowerCase().includes(normalizedSearch) ||
      invitedByText.includes(normalizedSearch) ||
      (attendee.phone || "").toLowerCase().includes(normalizedSearch);

    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "confirmed" && attendee.confirmed) ||
      (statusFilter === "pending" && !attendee.confirmed);

    const matchesInviter =
      inviterFilter === "all" ||
      (inviterFilter === ATTENDEE_SELF_INVITE_FILTER && !attendee.inviter_id) ||
      attendee.inviter_id === inviterFilter;

    return matchesSearch && matchesStatus && matchesInviter;
  });
}

export function getAttendeesForInviter<T extends FilterableAttendee>(
  attendees: readonly T[],
  inviterId: string,
  options: { searchTerm?: string; statusFilter?: AttendeeStatusFilter } = {},
): T[] {
  return filterChurchAttendees(attendees, {
    searchTerm: options.searchTerm ?? "",
    statusFilter: options.statusFilter ?? "all",
    inviterFilter: inviterId,
  });
}

export function buildLiveInviterCounts(
  inviters: readonly ChurchAdminInviterSummary[],
  attendees: readonly FilterableAttendee[],
): Map<string, { total: number; confirmed: number; pending: number }> {
  const counts = new Map<string, { total: number; confirmed: number; pending: number }>();

  for (const inv of inviters) {
    counts.set(inv.id, { total: 0, confirmed: 0, pending: 0 });
  }

  for (const attendee of attendees) {
    if (!attendee.inviter_id) continue;
    const entry = counts.get(attendee.inviter_id) ?? { total: 0, confirmed: 0, pending: 0 };
    entry.total += 1;
    if (attendee.confirmed) {
      entry.confirmed += 1;
    } else {
      entry.pending += 1;
    }
    counts.set(attendee.inviter_id, entry);
  }

  return counts;
}

export function enrichInvitersWithLiveCounts<T extends ChurchAdminInviterSummary>(
  inviters: readonly T[],
  liveCounts: Map<string, { total: number; confirmed: number; pending: number }>,
): Array<T & { invite_count: number; confirmed_count: number }> {
  return inviters.map((inv) => {
    const counts = liveCounts.get(inv.id);
    return {
      ...inv,
      invite_count: counts?.total ?? inv.invite_count ?? 0,
      confirmed_count: counts?.confirmed ?? inv.confirmed_count ?? 0,
    };
  });
}

export function filterIdsToConfirm<T extends Pick<FilterableAttendee, "id" | "confirmed">>(
  attendees: readonly T[],
): string[] {
  return attendees.filter((attendee) => !attendee.confirmed).map((attendee) => attendee.id);
}

export function filterIdsToUnconfirm<T extends Pick<FilterableAttendee, "id" | "confirmed">>(
  attendees: readonly T[],
): string[] {
  return attendees.filter((attendee) => Boolean(attendee.confirmed)).map((attendee) => attendee.id);
}

export function partitionAttendeeIdsByConfirmation<
  T extends Pick<FilterableAttendee, "id" | "confirmed">,
>(
  attendees: readonly T[],
  selectedIds: readonly string[],
): { confirmableIds: string[]; unconfirmableIds: string[] } {
  if (selectedIds.length === 0) {
    return { confirmableIds: [], unconfirmableIds: [] };
  }
  const selectedSet = new Set(selectedIds);
  const confirmableIds: string[] = [];
  const unconfirmableIds: string[] = [];

  for (const attendee of attendees) {
    if (!selectedSet.has(attendee.id)) continue;
    if (attendee.confirmed) {
      unconfirmableIds.push(attendee.id);
    } else {
      confirmableIds.push(attendee.id);
    }
  }

  return { confirmableIds, unconfirmableIds };
}

