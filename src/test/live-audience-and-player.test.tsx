// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const mocks = vi.hoisted(() => {
  const apiCalls: Array<{ url: string; method: string; body: any }> = [];

  const makeSelectChain = (rows: any[], singleObj?: any) => {
    const chain: any = {
      data: rows,
      error: null,
      count: rows.length,
      eq: () => chain,
      gte: () => chain,
      in: () => chain,
      order: () => chain,
      range: () => Promise.resolve({ data: rows, error: null, count: rows.length }),
      limit: () => Promise.resolve({ data: rows, error: null }),
      single: () => Promise.resolve({ data: singleObj ?? rows[0] ?? null, error: null }),
      maybeSingle: () => Promise.resolve({ data: singleObj ?? rows[0] ?? null, error: null }),
      then: (resolve: any) =>
        Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve),
    };
    return chain;
  };

  const from = vi.fn((table: string) => {
    if (table === "user_roles") {
      return {
        select: () => makeSelectChain([{ user_id: "super-1", role: "super_admin" }]),
      };
    }
    if (table === "live_stream_settings") {
      return {
        select: () =>
          makeSelectChain([
            {
              id: "ls-1",
              is_active: true,
              stream_url: "https://www.youtube.com/live/dQw4w9WgXcQ",
              url: "https://www.youtube.com/live/dQw4w9WgXcQ",
              updated_at: "2026-10-01T10:00:00Z",
            },
          ]),
      };
    }
    if (table === "online_registrants") {
      return {
        select: () =>
          makeSelectChain([
            {
              id: "reg-1",
              program_id: null,
              full_name: "Grace Mensah",
              email: "grace@example.com",
              phone: "+233240001122",
              residential_address: "Korle Gonno, Accra",
              social_platform: "Telegram",
              social_handle: "@gracemensah",
              preferred_stream_platform: "YouTube",
              access_code: "KSW4829",
              confirmed: true,
              attended: true,
              connected_platform: "YouTube",
              connection_count: 1,
              created_at: "2026-09-20T12:00:00Z",
            },
          ]),
      };
    }
    if (table === "live_participants") {
      return {
        select: () =>
          makeSelectChain([
            {
              id: "lp-1",
              viewer_key: "v-1",
              name: "Grace Mensah",
              platform: "YouTube",
              access_code: "KSW4829",
              source_type: "stream_code",
              joined_at: "2026-10-01T18:05:00Z",
              created_at: "2026-10-01T18:05:00Z",
            },
          ]),
      };
    }
    if (table === "churches") {
      return {
        select: () =>
          makeSelectChain([
            { id: "c-1", name: "Korle Bu Central", target: 100, confirmed: 10, is_external: false },
          ]),
      };
    }
    return { select: () => makeSelectChain([]) };
  });

  const rpc = vi.fn(async () => ({ data: null, error: null }));

  return {
    apiCalls,
    from,
    rpc,
  };
});

vi.mock("@/integrations/supabase/client", () => {
  const channelMock = {
    on: vi.fn().mockReturnThis(),
    subscribe: vi.fn().mockReturnThis(),
    track: vi.fn(),
    presenceState: vi.fn(() => ({})),
  };
  const client = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "super-1", email: "super@ksw.org" } },
      }),
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: "test-super-jwt" } },
      }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signOut: vi.fn(),
    },
    channel: vi.fn(() => channelMock),
    removeChannel: vi.fn(),
    from: (...args: [string]) => mocks.from(...args),
    rpc: (...args: [string]) => mocks.rpc(...args),
  };
  return {
    supabase: client,
    rawSupabase: client,
  };
});

vi.mock("@/components/Navbar", () => ({
  default: () => <nav data-testid="mock-navbar" />,
}));

vi.mock("@/components/NotificationsMenu", () => ({
  NotificationsMenu: () => null,
}));

import { CleanLivePlayer } from "@/components/CleanLivePlayer";
import LiveStream from "@/pages/LiveStream";
import SuperAdminDashboard from "@/pages/SuperAdminDashboard";

describe("CleanLivePlayer & Cross-Platform Live Audience Tracking", () => {
  beforeEach(() => {
    mocks.apiCalls.length = 0;
    localStorage.clear();

    let nativeMetricsState: Array<{
      platform: string;
      native_live_viewers: number;
      source_mode: string;
    }> = [
      {
        platform: "YouTube",
        native_live_viewers: 84,
        source_mode: "auto_api",
      },
    ];

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      const method = (init?.method || "GET").toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : null;

      if (url.includes("/api/live_audience")) {
        mocks.apiCalls.push({ url, method, body });

        if (method === "POST" && body?.action === "heartbeat") {
          return new Response(
            JSON.stringify({
              ok: true,
              activeWatchers: 19,
              platform: body.platform || "Website",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        if (method === "POST" && body?.action === "set_native_count") {
          nativeMetricsState = [
            ...nativeMetricsState.filter((m) => m.platform !== body.platform),
            {
              platform: body.platform,
              native_live_viewers: body.liveViewers,
              source_mode: "studio_manual",
            },
          ];
          return new Response(
            JSON.stringify({
              ok: true,
              activeWatchers: 19,
              linkWatchersByPlatform: { TikTok: 12, YouTube: 7 },
              nativeMetrics: nativeMetricsState,
              integrations: {
                youtubeApiConfigured: true,
                detectedYoutubeVideoId: "dQw4w9WgXcQ",
                facebookApiConfigured: false,
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            ok: true,
            activeWatchers: 19,
            linkWatchersByPlatform: { TikTok: 12, YouTube: 7 },
            nativeMetrics: nativeMetricsState,
            integrations: {
              youtubeApiConfigured: true,
              detectedYoutubeVideoId: "dQw4w9WgXcQ",
              facebookApiConfigured: false,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;
  });

  it("CleanLivePlayer suppresses YouTube thumbnail & chrome and dispatches unMute command on sound toggle", () => {
    render(
      <div style={{ width: 640, height: 360 }}>
        <CleanLivePlayer url="https://www.youtube.com/live/dQw4w9WgXcQ" />
      </div>,
    );

    const player = screen.getByTestId("clean-live-player");
    const iframe = player.querySelector("iframe") as HTMLIFrameElement;
    expect(iframe).toBeTruthy();

    const src = iframe.getAttribute("src") || "";
    expect(src).toContain("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(src).toContain("controls=0");
    expect(src).toContain("modestbranding=1");
    expect(src).toContain("rel=0");
    expect(src).toContain("iv_load_policy=3");
    expect(src).toContain("disablekb=1");
    expect(src).toContain("fs=0");
    expect(iframe.className).toContain("pointer-events-none");

    // Stage mask hides pre-playback YouTube thumbnail until playerState === 1 (PLAYING)
    expect(screen.getByTestId("video-stage-mask")).toBeTruthy();

    act(() => {
      window.dispatchEvent(
        new MessageEvent("message", {
          origin: "https://www.youtube-nocookie.com",
          data: JSON.stringify({ event: "onStateChange", info: 1 }),
        }),
      );
    });

    expect(screen.queryByTestId("video-stage-mask")).toBeNull();

    const postMessageSpy = vi.fn();
    Object.defineProperty(iframe, "contentWindow", {
      value: { postMessage: postMessageSpy },
      configurable: true,
    });

    const soundBtn = screen.getByRole("button", { name: /Unmute live video/i });
    fireEvent.click(soundBtn);

    expect(screen.getByText(/Sound On/i)).toBeTruthy();
    expect(postMessageSpy).toHaveBeenCalledWith(
      JSON.stringify({ event: "command", func: "unMute", args: [] }),
      "*",
    );
  });

  it("automatically sends referral platform heartbeat on /live?platform=tiktok before modal check-in", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/live?platform=tiktok"]}>
          <LiveStream />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      const hb = mocks.apiCalls.find(
        (c) => c.method === "POST" && c.body?.action === "heartbeat",
      );
      expect(hb).toBeTruthy();
      expect(hb?.body?.platform).toBe("TikTok");
    });

    expect(await screen.findByText(/19 Watching/i)).toBeTruthy();
    const iframe = screen.getByTestId("clean-live-player").querySelector("iframe");
    expect(iframe?.getAttribute("src")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
  });

  it("shows Preview Video Only toggle and unified cross-platform live audience counts in SuperAdminDashboard", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <SuperAdminDashboard />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const liveTab = await screen.findByRole("button", { name: /Live Broadcast/i });
    fireEvent.click(liveTab);

    const previewBtn = await screen.findByRole("button", { name: /Preview Video Only/i });
    fireEvent.click(previewBtn);

    expect(await screen.findByTestId("clean-live-player")).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText(/103 live/i)).toBeTruthy();
    });
    expect(screen.getByText(/YouTube API Auto-Sync Active/i)).toBeTruthy();

    // Update native count for TikTok inline
    const editBtn = screen.getByTitle(/Update native live viewer count for TikTok/i);
    fireEvent.click(editBtn);

    const numberInput = screen.getByDisplayValue("0") as HTMLInputElement;
    fireEvent.change(numberInput, { target: { value: "45" } });
    fireEvent.click(screen.getByRole("button", { name: /^Save$/i }));

    await waitFor(() => {
      const saveCall = mocks.apiCalls.find(
        (c) => c.method === "POST" && c.body?.action === "set_native_count",
      );
      expect(saveCall?.body).toMatchObject({
        action: "set_native_count",
        platform: "TikTok",
        liveViewers: 45,
      });
    });

    await waitFor(() => {
      expect(screen.getByText(/148 live/i)).toBeTruthy();
    });
  });
});
