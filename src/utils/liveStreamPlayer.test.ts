import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  extractVimeoVideoId,
  extractYouTubeVideoId,
  isDirectMediaStreamUrl,
  resolveVideoOnlyStreamConfig,
} from "./liveStreamPlayer";

describe("liveStreamPlayer helpers", () => {
  it("extracts YouTube video IDs from watch, youtu.be, live, shorts, and embed URLs", () => {
    assert.equal(extractYouTubeVideoId("https://www.youtube.com/watch?v=dQw4w9WgXcQ"), "dQw4w9WgXcQ");
    assert.equal(extractYouTubeVideoId("https://youtu.be/abc123DEF45?si=test"), "abc123DEF45");
    assert.equal(extractYouTubeVideoId("https://www.youtube.com/live/liveStream99?feature=share"), "liveStream99");
    assert.equal(extractYouTubeVideoId("https://youtube.com/shorts/shortId123"), "shortId123");
    assert.equal(extractYouTubeVideoId("https://www.youtube.com/embed/live123"), "live123");
    assert.equal(extractYouTubeVideoId("https://example.com/video"), null);
  });

  it("builds strict youtube-nocookie video-only embeds with controls and branding disabled", () => {
    const cfg = resolveVideoOnlyStreamConfig(
      "https://www.youtube.com/live/ksw2026live",
      "https://korlebustandsinworship.org",
    );
    assert.equal(cfg.kind, "youtube");
    assert.equal(cfg.videoId, "ksw2026live");
    assert.match(cfg.embedUrl, /^https:\/\/www\.youtube-nocookie\.com\/embed\/ksw2026live\?/);
    assert.match(cfg.embedUrl, /controls=0/);
    assert.match(cfg.embedUrl, /modestbranding=1/);
    assert.match(cfg.embedUrl, /rel=0/);
    assert.match(cfg.embedUrl, /iv_load_policy=3/);
    assert.match(cfg.embedUrl, /disablekb=1/);
    assert.match(cfg.embedUrl, /fs=0/);
    assert.match(cfg.embedUrl, /autoplay=1/);
    assert.match(cfg.embedUrl, /mute=1/);
    assert.match(cfg.embedUrl, /enablejsapi=1/);
  });

  it("builds Vimeo background embeds and detects direct HTML5 video streams", () => {
    assert.equal(extractVimeoVideoId("https://vimeo.com/123456789"), "123456789");
    const vimeoCfg = resolveVideoOnlyStreamConfig("https://vimeo.com/123456789");
    assert.equal(vimeoCfg.kind, "vimeo");
    assert.match(vimeoCfg.embedUrl, /background=1/);
    assert.match(vimeoCfg.embedUrl, /controls=0/);

    assert.equal(isDirectMediaStreamUrl("https://cdn.example.com/live.mp4?token=1"), true);
    assert.equal(isDirectMediaStreamUrl("https://cdn.example.com/stream.m3u8"), true);
    const videoCfg = resolveVideoOnlyStreamConfig("https://cdn.example.com/live.mp4");
    assert.equal(videoCfg.kind, "video");
  });
});
