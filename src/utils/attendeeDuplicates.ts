export interface AttendeeDuplicateCandidate {
  id: string;
  full_name: string;
  phone?: string | null;
  email?: string | null;
  church_id?: string | null;
  confirmed?: boolean | null;
  created_at?: string | null;
  churches?: { name?: string | null } | null;
  inviters?: { full_name?: string | null } | null;
}

export interface DuplicateAttendeeGroup<T extends AttendeeDuplicateCandidate> {
  key: string;
  reason: "Name & Contact" | "Same Contact";
  keep: T;
  duplicates: T[];
}

export function normalizeAttendeeName(name: string | null | undefined): string {
  return String(name ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
}

export function normalizeAttendeePhone(phone: string | null | undefined): string {
  const digits = String(phone ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("233") && digits.length === 12) {
    return `0${digits.slice(3)}`;
  }
  return digits;
}

function compareKeeperPriority(a: AttendeeDuplicateCandidate, b: AttendeeDuplicateCandidate): number {
  const confirmedDiff = Number(Boolean(b.confirmed)) - Number(Boolean(a.confirmed));
  if (confirmedDiff !== 0) return confirmedDiff;

  const aTime = a.created_at ? Date.parse(a.created_at) : Number.MAX_SAFE_INTEGER;
  const bTime = b.created_at ? Date.parse(b.created_at) : Number.MAX_SAFE_INTEGER;
  if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
    return aTime - bTime;
  }
  return a.id.localeCompare(b.id);
}

/**
 * Groups duplicate attendees within the same church (or global scope if church_id is absent)
 * by normalized phone contact and/or normalized full name + phone contact.
 */
export function findDuplicateAttendees<T extends AttendeeDuplicateCandidate>(
  attendees: T[],
): DuplicateAttendeeGroup<T>[] {
  const byContactAndScope = new Map<string, T[]>();

  for (const item of attendees) {
    const scope = item.church_id || "__global__";
    const normPhone = normalizeAttendeePhone(item.phone);
    const normName = normalizeAttendeeName(item.full_name);

    const groupKey = normPhone
      ? `${scope}:phone:${normPhone}`
      : normName
        ? `${scope}:name:${normName}`
        : "";

    if (!groupKey) continue;
    const list = byContactAndScope.get(groupKey) ?? [];
    list.push(item);
    byContactAndScope.set(groupKey, list);
  }

  const groups: DuplicateAttendeeGroup<T>[] = [];
  for (const [key, items] of byContactAndScope.entries()) {
    if (items.length < 2) continue;

    const sorted = [...items].sort(compareKeeperPriority);
    const [keep, ...duplicates] = sorted;
    const keepName = normalizeAttendeeName(keep.full_name);
    const allSameName = duplicates.every(
      (d) => normalizeAttendeeName(d.full_name) === keepName,
    );

    groups.push({
      key,
      reason: allSameName ? "Name & Contact" : "Same Contact",
      keep,
      duplicates,
    });
  }

  return groups;
}

export function hasDuplicateAttendeeContact<T extends Pick<AttendeeDuplicateCandidate, "phone">>(
  attendees: T[],
  phone: string | null | undefined,
): boolean {
  const target = normalizeAttendeePhone(phone);
  if (!target) return false;
  return attendees.some((item) => normalizeAttendeePhone(item.phone) === target);
}
