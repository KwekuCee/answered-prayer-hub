import React, { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, Volume2, VolumeX } from "lucide-react";
import WorshipLoader from "@/components/WorshipLoader";
import { resolveVideoOnlyStreamConfig } from "@/utils/liveStreamPlayer";

export interface CleanLivePlayerProps {
  url?: string | null;
  title?: string;
  className?: string;
}

/**
 * Renders a distraction-free, video-only live stream player:
 * - Suppresses YouTube thumbnails before playback by masking until playback begins
 * - Disables YouTube controls, branding, annotations, related videos, and hover/click UI
 * - Exposes only discreet mute/unmute and fullscreen buttons on our own wrapper
 */
export const CleanLivePlayer: React.FC<CleanLivePlayerProps> = ({
  url,
  title = "Live Broadcast Video",
  className = "",
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const origin = typeof window !== "undefined" ? window.location.origin : undefined;
  const config = useMemo(() => resolveVideoOnlyStreamConfig(url, origin), [url, origin]);

  const [isPlayingReady, setIsPlayingReady] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    setIsPlayingReady(false);
    setIsMuted(true);
  }, [config.embedUrl]);

  // Listen for YouTube IFrame API playerState === 1 (PLAYING) so the static thumbnail never flashes
  useEffect(() => {
    if (config.kind !== "youtube") return;

    const handleMessage = (event: MessageEvent) => {
      if (
        !String(event.origin || "").includes("youtube") &&
        !String(event.origin || "").includes("youtube-nocookie")
      ) {
        return;
      }
      try {
        const data = typeof event.data === "string" ? JSON.parse(event.data) : event.data;
        if (
          data?.event === "onStateChange" &&
          data?.info === 1
        ) {
          setIsPlayingReady(true);
        }
        if (
          data?.event === "infoDelivery" &&
          data?.info &&
          data.info.playerState === 1
        ) {
          setIsPlayingReady(true);
        }
      } catch {
        // Ignore non-JSON postMessages
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [config.kind]);

  useEffect(() => {
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const sendYouTubeCommand = (func: string, args: unknown[] = []) => {
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    target.postMessage(
      JSON.stringify({
        event: "command",
        func,
        args,
      }),
      "*",
    );
  };

  const handleIframeLoad = () => {
    if (config.kind === "youtube") {
      try {
        iframeRef.current?.contentWindow?.postMessage(
          JSON.stringify({ event: "listening", id: 1 }),
          "*",
        );
        sendYouTubeCommand("mute");
        sendYouTubeCommand("playVideo");
      } catch {
        // Fallback handled by safety timer below
      }
      // Safety fallback if cross-origin postMessage events are blocked in sandboxed environments
      window.setTimeout(() => {
        setIsPlayingReady(true);
      }, 1800);
      return;
    }

    setIsPlayingReady(true);
  };

  const handleToggleMute = () => {
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);

    if (config.kind === "video" && videoRef.current) {
      videoRef.current.muted = nextMuted;
      return;
    }
    if (config.kind === "youtube") {
      sendYouTubeCommand(nextMuted ? "mute" : "unMute");
      sendYouTubeCommand("playVideo");
      return;
    }
    if (config.kind === "vimeo") {
      iframeRef.current?.contentWindow?.postMessage(
        JSON.stringify({ method: "setVolume", value: nextMuted ? 0 : 1 }),
        "*",
      );
    }
  };

  const handleToggleFullscreen = async () => {
    const el = containerRef.current;
    if (!el) return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await el.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframes
    }
  };

  if (config.kind === "empty") {
    return null;
  }

  return (
    <div
      ref={containerRef}
      data-testid="clean-live-player"
      className={`relative w-full h-full bg-black overflow-hidden select-none group ${className}`}
    >
      {config.kind === "video" ? (
        <video
          ref={videoRef}
          key={config.embedUrl}
          src={config.embedUrl}
          autoPlay
          muted={isMuted}
          playsInline
          onPlaying={() => setIsPlayingReady(true)}
          onCanPlay={() => setIsPlayingReady(true)}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      ) : (
        <iframe
          ref={iframeRef}
          key={config.embedUrl}
          src={config.embedUrl}
          title={title}
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
          onLoad={handleIframeLoad}
          className={`absolute inset-0 w-full h-full border-0 ${
            config.kind === "youtube" || config.kind === "vimeo"
              ? "pointer-events-none scale-[1.01]"
              : ""
          }`}
        />
      )}

      {/* Mask any pre-playback YouTube thumbnail & play chrome until active video playback starts */}
      {!isPlayingReady && (
        <div
          data-testid="video-stage-mask"
          className="absolute inset-0 z-10 bg-black flex items-center justify-center transition-opacity duration-500"
        >
          <WorshipLoader size="md" label="Connecting Stream..." />
        </div>
      )}

      {/* Minimal native audio/fullscreen controls (never exposes YouTube overlays) */}
      {(config.kind === "youtube" || config.kind === "vimeo" || config.kind === "video") && (
        <div className="absolute bottom-3 right-3 z-20 flex items-center gap-2 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
          <button
            type="button"
            onClick={handleToggleMute}
            aria-label={isMuted ? "Unmute live video" : "Mute live video"}
            className="inline-flex items-center gap-1.5 rounded-xl bg-black/75 backdrop-blur-md border border-gold/30 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-black hover:border-gold transition-colors"
          >
            {isMuted ? (
              <>
                <VolumeX className="w-3.5 h-3.5 text-gold" /> Tap for Sound
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-400" /> Sound On
              </>
            )}
          </button>
          <button
            type="button"
            onClick={handleToggleFullscreen}
            aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="inline-flex items-center justify-center rounded-xl bg-black/75 backdrop-blur-md border border-border/50 p-1.5 text-foreground hover:border-gold transition-colors"
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      )}
    </div>
  );
};
