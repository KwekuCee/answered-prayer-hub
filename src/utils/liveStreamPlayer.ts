export type LivePlayerKind = "empty" | "youtube" | "vimeo" | "video" | "iframe";

export interface VideoOnlyStreamConfig {
  kind: LivePlayerKind;
  embedUrl: string;
  rawUrl: string;
  videoId?: string;
}

const YOUTUBE_ID_REGEX = /^[A-Za-z0-9_-]{6,}$/;

export function extractYouTubeVideoId(rawUrl: string): string | null {
  const input = String(rawUrl ?? "").trim();
  if (!input) return null;

  try {
    const parsed = new URL(input);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();

    if (host === "youtu.be") {
      const segment = parsed.pathname.split("/").filter(Boolean)[0] || "";
      return YOUTUBE_ID_REGEX.test(segment) ? segment : null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      const vParam = parsed.searchParams.get("v");
      if (vParam && YOUTUBE_ID_REGEX.test(vParam)) {
        return vParam;
      }

      const segments = parsed.pathname.split("/").filter(Boolean);
      if (
        segments.length >= 2 &&
        (segments[0] === "embed" ||
          segments[0] === "live" ||
          segments[0] === "shorts" ||
          segments[0] === "v")
      ) {
        const candidate = segments[1];
        return YOUTUBE_ID_REGEX.test(candidate) ? candidate : null;
      }
    }
  } catch {
    const fallbackMatch = input.match(/(?:v=|youtu\.be\/|youtube\.com\/(?:embed|live|shorts)\/)([A-Za-z0-9_-]{6,})/);
    if (fallbackMatch?.[1]) {
      return fallbackMatch[1];
    }
  }

  return null;
}

export function extractVimeoVideoId(rawUrl: string): string | null {
  const input = String(rawUrl ?? "").trim();
  if (!input) return null;

  try {
    const parsed = new URL(input);
    const host = parsed.hostname.replace(/^www\./i, "").toLowerCase();
    if (host !== "vimeo.com" && host !== "player.vimeo.com") return null;
    const segments = parsed.pathname.split("/").filter(Boolean);
    const numericSegment = [...segments].reverse().find((s) => /^\d{5,}$/.test(s));
    return numericSegment || null;
  } catch {
    return null;
  }
}

export function isDirectMediaStreamUrl(rawUrl: string): boolean {
  const input = String(rawUrl ?? "").trim().toLowerCase();
  if (!input) return false;
  const cleanPath = input.split("?")[0].split("#")[0];
  return (
    cleanPath.endsWith(".mp4") ||
    cleanPath.endsWith(".webm") ||
    cleanPath.endsWith(".ogg") ||
    cleanPath.endsWith(".m3u8")
  );
}

/**
 * Resolves any live stream URL into a strict video-only embed configuration
 * with thumbnails, overlays, related videos, and platform UI features suppressed.
 */
export function resolveVideoOnlyStreamConfig(
  rawUrl?: string | null,
  origin?: string,
): VideoOnlyStreamConfig {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) {
    return { kind: "empty", embedUrl: "", rawUrl: "" };
  }

  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) {
    const params = new URLSearchParams({
      autoplay: "1",
      mute: "1",
      controls: "0",
      modestbranding: "1",
      rel: "0",
      playsinline: "1",
      iv_load_policy: "3",
      disablekb: "1",
      fs: "0",
      showinfo: "0",
      cc_load_policy: "0",
      enablejsapi: "1",
    });
    if (origin && /^https?:\/\//i.test(origin)) {
      params.set("origin", origin);
    }
    return {
      kind: "youtube",
      videoId: ytId,
      rawUrl: trimmed,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytId}?${params.toString()}`,
    };
  }

  const vimeoId = extractVimeoVideoId(trimmed);
  if (vimeoId) {
    const params = new URLSearchParams({
      background: "1",
      autoplay: "1",
      muted: "1",
      controls: "0",
      title: "0",
      byline: "0",
      portrait: "0",
    });
    return {
      kind: "vimeo",
      videoId: vimeoId,
      rawUrl: trimmed,
      embedUrl: `https://player.vimeo.com/video/${vimeoId}?${params.toString()}`,
    };
  }

  if (isDirectMediaStreamUrl(trimmed)) {
    return {
      kind: "video",
      rawUrl: trimmed,
      embedUrl: trimmed,
    };
  }

  if (/^https?:\/\//i.test(trimmed)) {
    const sep = trimmed.includes("?") ? "&" : "?";
    return {
      kind: "iframe",
      rawUrl: trimmed,
      embedUrl: `${trimmed}${sep}autoplay=1&mute=1`,
    };
  }

  return { kind: "empty", embedUrl: "", rawUrl: trimmed };
}
