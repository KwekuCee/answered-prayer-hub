import { isValidEmailAddress } from "./churchAlertEmail";

export const ONLINE_ADMIN_ALERT_RECIPIENTS = [
  "essilfiem3@gmail.com",
  "semefatetteh@gmail.com",
] as const;

export const SOCIAL_MEDIA_PLATFORMS = [
  "Telegram",
  "YouTube",
  "TikTok",
  "Instagram",
  "Facebook",
  "X (Twitter)",
  "WhatsApp",
  "Other",
] as const;

export const STREAM_PLATFORMS = [
  "Website",
  "YouTube",
  "Instagram",
  "TikTok",
  "Telegram",
  "Facebook",
  "Other",
] as const;

export type StreamPlatform = (typeof STREAM_PLATFORMS)[number];

export const DEFAULT_ACCRA_MAP_CENTER = {
  lat: 5.5376,
  lng: -0.2274,
} as const;

export interface OnlineRegistrationInput {
  fullName: string;
  email: string;
  phone: string;
  residentialAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  placeId?: string | null;
  socialPlatform: string;
  socialHandle: string;
  preferredStreamPlatform?: string;
  prayerExpectation?: string;
}

export interface NormalizedOnlineRegistrationInput {
  fullName: string;
  email: string;
  phone: string;
  residentialAddress: string;
  latitude: number | null;
  longitude: number | null;
  placeId: string | null;
  socialPlatform: string;
  socialHandle: string;
  preferredStreamPlatform: string;
  prayerExpectation: string | null;
}

export interface OnlineRegistrantRecord {
  id: string;
  program_id?: string | null;
  full_name: string;
  email: string;
  phone: string;
  residential_address: string;
  latitude?: number | null;
  longitude?: number | null;
  place_id?: string | null;
  social_platform: string;
  social_handle: string;
  preferred_stream_platform?: string | null;
  prayer_expectation?: string | null;
  access_code: string;
  confirmed: boolean;
  attended: boolean;
  connected_at?: string | null;
  last_seen_at?: string | null;
  connected_platform?: string | null;
  connection_count?: number | null;
  created_at: string;
}

export interface LivePlatformParticipantRecord {
  id: string;
  viewer_key?: string | null;
  name?: string | null;
  contact?: string | null;
  location?: string | null;
  platform?: string | null;
  social_platform?: string | null;
  social_handle?: string | null;
  access_code?: string | null;
  online_registrant_id?: string | null;
  source_type?: string | null;
  notes?: string | null;
  joined_at?: string | null;
  created_at?: string | null;
}

const KSW_CODE_REGEX = /^KSW\d{4}$/;

export function normalizeKswAccessCode(raw: string): string {
  const compact = String(raw ?? "")
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "");
  if (!compact) return "";
  if (/^\d{4}$/.test(compact)) {
    return `KSW${compact}`;
  }
  return compact;
}

export function isValidKswAccessCode(raw: string): boolean {
  return KSW_CODE_REGEX.test(normalizeKswAccessCode(raw));
}

export function generateKswCodeCandidate(randomFn: () => number = Math.random): string {
  const num = Math.floor(Math.max(0, Math.min(0.999999, randomFn())) * 10000);
  return `KSW${String(num).padStart(4, "0")}`;
}

export function formatSocialHandle(raw: string, platform: string): string {
  const trimmed = String(raw ?? "").trim().replace(/\s+/g, "");
  if (!trimmed) return "";
  const lowerPlatform = platform.trim().toLowerCase();
  if (lowerPlatform === "whatsapp" || /^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return trimmed.startsWith("@") ? trimmed : `@${trimmed}`;
}

export function normalizeStreamPlatform(raw: string | null | undefined): StreamPlatform {
  const clean = String(raw ?? "").trim().toLowerCase();
  if (!clean) return "Website";
  if (clean === "yt" || clean.includes("youtube")) return "YouTube";
  if (clean === "ig" || clean.includes("insta")) return "Instagram";
  if (clean === "tt" || clean.includes("tiktok")) return "TikTok";
  if (clean === "tg" || clean.includes("telegram")) return "Telegram";
  if (clean === "fb" || clean.includes("facebook")) return "Facebook";
  if (clean === "web" || clean === "site" || clean === "website" || clean === "direct") {
    return "Website";
  }
  return "Other";
}

export function extractPlatformFromSearch(search: string): StreamPlatform | null {
  if (!search) return null;
  const params = new URLSearchParams(search.startsWith("?") ? search : `?${search}`);
  const raw = params.get("platform") || params.get("source") || params.get("utm_source");
  if (!raw || !raw.trim()) return null;
  return normalizeStreamPlatform(raw);
}

export function validateOnlineRegistrationInput(
  input: OnlineRegistrationInput,
): { ok: true; data: NormalizedOnlineRegistrationInput } | { ok: false; error: string } {
  const fullName = String(input.fullName ?? "").trim();
  const email = String(input.email ?? "").trim().toLowerCase();
  const phone = String(input.phone ?? "").trim();
  const residentialAddress = String(input.residentialAddress ?? "").trim();
  const socialPlatform = String(input.socialPlatform ?? "").trim();
  const rawHandle = String(input.socialHandle ?? "").trim();
  const preferredStreamPlatform = normalizeStreamPlatform(
    input.preferredStreamPlatform || "Website",
  );
  const prayerExpectation = String(input.prayerExpectation ?? "").trim() || null;

  if (fullName.length < 2 || fullName.length > 200) {
    return { ok: false, error: "Please enter your full name." };
  }
  if (!isValidEmailAddress(email)) {
    return { ok: false, error: "Please enter a valid email address." };
  }
  const phoneDigits = phone.replace(/\D/g, "");
  if (phoneDigits.length < 7 || phone.length > 50) {
    return { ok: false, error: "Please enter a valid contact phone number." };
  }
  if (residentialAddress.length < 3 || residentialAddress.length > 500) {
    return {
      ok: false,
      error: "Please pinpoint or enter your residential address.",
    };
  }
  if (!socialPlatform) {
    return { ok: false, error: "Please select an active social media platform." };
  }
  const socialHandle = formatSocialHandle(rawHandle, socialPlatform);
  if (!socialHandle || socialHandle === "@") {
    return { ok: false, error: "Please enter your social media handle or username." };
  }

  const lat =
    typeof input.latitude === "number" && Number.isFinite(input.latitude)
      ? Number(input.latitude.toFixed(6))
      : null;
  const lng =
    typeof input.longitude === "number" && Number.isFinite(input.longitude)
      ? Number(input.longitude.toFixed(6))
      : null;

  return {
    ok: true,
    data: {
      fullName,
      email,
      phone,
      residentialAddress,
      latitude: lat,
      longitude: lng,
      placeId: input.placeId ? String(input.placeId).trim() || null : null,
      socialPlatform,
      socialHandle,
      preferredStreamPlatform,
      prayerExpectation,
    },
  };
}

export function formatCoordinatesLabel(
  lat?: number | null,
  lng?: number | null,
): string | null {
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function buildGoogleMapsPinUrl(
  lat?: number | null,
  lng?: number | null,
  fallbackAddress?: string | null,
): string | null {
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng)
  ) {
    return `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;
  }
  const cleanAddr = String(fallbackAddress ?? "").trim();
  if (!cleanAddr) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(cleanAddr)}`;
}

export interface PlatformBreakdownItem {
  platform: StreamPlatform;
  connectedCount: number;
  linkParticipantsCount: number;
  codeVerifiedCount: number;
}

export interface OnlineAttendanceSummary {
  totalRegistered: number;
  totalConfirmed: number;
  totalAttended: number;
  pendingWatchCount: number;
  totalStreamParticipants: number;
  platformBreakdown: PlatformBreakdownItem[];
}

export function summarizeOnlineAttendance(
  registrants: readonly OnlineRegistrantRecord[],
  participants: readonly LivePlatformParticipantRecord[],
): OnlineAttendanceSummary {
  const totalRegistered = registrants.length;
  const totalConfirmed = registrants.filter((r) => Boolean(r.confirmed)).length;
  const totalAttended = registrants.filter((r) => Boolean(r.attended)).length;
  const pendingWatchCount = Math.max(0, totalRegistered - totalAttended);

  const buckets: Record<
    StreamPlatform,
    { connectedCount: number; linkParticipantsCount: number; codeVerifiedCount: number }
  > = {
    Website: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
    YouTube: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
    Instagram: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
    TikTok: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
    Telegram: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
    Facebook: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
    Other: { connectedCount: 0, linkParticipantsCount: 0, codeVerifiedCount: 0 },
  };

  const trackedRegistrantIds = new Set<string>();

  for (const p of participants) {
    const plat = normalizeStreamPlatform(p.platform || p.social_platform || "Website");
    buckets[plat].connectedCount += 1;
    if (p.source_type === "stream_code" || p.online_registrant_id) {
      buckets[plat].codeVerifiedCount += 1;
      if (p.online_registrant_id) {
        trackedRegistrantIds.add(p.online_registrant_id);
      }
    } else {
      buckets[plat].linkParticipantsCount += 1;
    }
  }

  for (const r of registrants) {
    if (!r.attended || trackedRegistrantIds.has(r.id)) continue;
    const plat = normalizeStreamPlatform(
      r.connected_platform || r.preferred_stream_platform || "Website",
    );
    buckets[plat].connectedCount += 1;
    buckets[plat].codeVerifiedCount += 1;
  }

  const platformBreakdown: PlatformBreakdownItem[] = STREAM_PLATFORMS.map((platform) => ({
    platform,
    ...buckets[platform],
  })).sort((a, b) => b.connectedCount - a.connectedCount);

  return {
    totalRegistered,
    totalConfirmed,
    totalAttended,
    pendingWatchCount,
    totalStreamParticipants: participants.length,
    platformBreakdown,
  };
}

export function prepareOnlineRegistrantsExportRows(
  registrants: readonly OnlineRegistrantRecord[],
): Record<string, string | number>[] {
  return registrants.map((r) => ({
    "Full Name": r.full_name,
    "Access Code": r.access_code,
    Email: r.email,
    "Contact Phone": r.phone,
    "Residential Address": r.residential_address,
    Coordinates: formatCoordinatesLabel(r.latitude, r.longitude) || "",
    "Social Platform": r.social_platform,
    "Social Handle": r.social_handle,
    "Preferred Platform": r.preferred_stream_platform || "Website",
    Status: r.confirmed ? "Confirmed" : "Pending",
    "Live Attendance": r.attended ? "Attended" : "Not Yet Connected",
    "Connected Platform": r.connected_platform || "",
    "Connected At": r.connected_at ? new Date(r.connected_at).toLocaleString() : "",
    "Registered At": new Date(r.created_at).toLocaleString(),
  }));
}

export function preparePlatformParticipantsExportRows(
  participants: readonly LivePlatformParticipantRecord[],
): Record<string, string>[] {
  return participants.map((p) => ({
    "Participant Name": p.name || "Viewer",
    Platform: normalizeStreamPlatform(p.platform || p.social_platform),
    "Access Code": p.access_code || "",
    "Social Handle": p.social_handle || "",
    Contact: p.contact || "",
    Location: p.location || "",
    "Entry Type": p.source_type || "stream_code",
    Notes: p.notes || "",
    "Joined At": p.joined_at || p.created_at ? new Date((p.joined_at || p.created_at)!).toLocaleString() : "",
  }));
}
