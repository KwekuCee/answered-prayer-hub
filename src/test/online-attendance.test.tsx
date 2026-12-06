// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  const fetchCalls: Array<{ url: string; body: any }> = [];

  const onlineRegistrantsFixture = [
    {
      id: "reg-1",
      program_id: null,
      full_name: "Grace Mensah",
      email: "grace@example.com",
      phone: "+233240001122",
      residential_address: "Korle Gonno, Accra",
      latitude: 5.5376,
      longitude: -0.2274,
      place_id: "place-123",
      social_platform: "Telegram",
      social_handle: "@gracemensah",
      preferred_stream_platform: "YouTube",
      prayer_expectation: "Divine healing and peace",
      access_code: "KSW4829",
      confirmed: true,
      attended: true,
      connected_at: "2026-10-01T18:05:00Z",
      last_seen_at: "2026-10-01T18:10:00Z",
      connected_platform: "YouTube",
      connection_count: 1,
      created_at: "2026-09-20T12:00:00Z",
    },
  ];

  const liveParticipantsFixture = [
    {
      id: "lp-1",
      viewer_key: "v-1",
      name: "Grace Mensah",
      contact: "+233240001122",
      location: "Korle Gonno, Accra",
      platform: "YouTube",
      social_platform: "Telegram",
      social_handle: "@gracemensah",
      access_code: "KSW4829",
      online_registrant_id: "reg-1",
      source_type: "stream_code",
      notes: "Checked in with KSW4829",
      joined_at: "2026-10-01T18:05:00Z",
      created_at: "2026-10-01T18:05:00Z",
    },
    {
      id: "lp-2",
      viewer_key: "v-2",
      name: "Kwame Boateng",
      contact: null,
      location: "Kumasi, Ghana",
      platform: "Instagram",
      social_platform: "Instagram",
      social_handle: "@kwame_worship",
      access_code: null,
      online_registrant_id: null,
      source_type: "platform_link",
      notes: "Checked in via Instagram stream link",
      joined_at: "2026-10-01T18:15:00Z",
      created_at: "2026-10-01T18:15:00Z",
    },
  ];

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

  const rpc = vi.fn(async (fn: string, params: Record<string, unknown>) => {
    rpcCalls.push({ fn, params });
    if (fn === "register_online_participant") {
      return {
        data: {
          id: "reg-new-1",
          access_code: "KSW4829",
          full_name: params.p_full_name,
          email: params.p_email,
          confirmed: true,
        },
        error: null,
      };
    }
    if (fn === "verify_online_access_code") {
      return {
        data: {
          full_name: "Grace Mensah",
          access_code: "KSW4829",
          social_platform: "Telegram",
          social_handle: "@gracemensah",
          connected_platform: params.p_platform || "YouTube",
          residential_address: "Korle Gonno, Accra",
        },
        error: null,
      };
    }
    if (fn === "record_platform_stream_participant") {
      return { data: "lp-new-1", error: null };
    }
    return { data: null, error: null };
  });

  const from = vi.fn((table: string) => {
    if (table === "user_roles") {
      return {
        select: () => makeSelectChain([{ user_id: "super-1", role: "super_admin" }]),
      };
    }
    if (table === "online_registrants") {
      return {
        select: () => makeSelectChain(onlineRegistrantsFixture),
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
        delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
    }
    if (table === "live_participants") {
      return {
        select: () => makeSelectChain(liveParticipantsFixture),
        delete: () => ({ eq: () => Promise.resolve({ error: null }) }),
      };
    }
    if (table === "live_stream_settings") {
      return {
        select: () =>
          makeSelectChain([
            {
              id: "ls-1",
              is_active: true,
              url: "https://www.youtube.com/embed/live123",
              updated_at: "2026-10-01T10:00:00Z",
            },
          ]),
      };
    }
    if (table === "live_stream_watchers") {
      return {
        select: () => makeSelectChain([], null),
        upsert: () => Promise.resolve({ error: null }),
        update: () => ({ eq: () => Promise.resolve({ error: null }) }),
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

  return {
    rpc,
    from,
    rpcCalls,
    fetchCalls,
  };
});

vi.mock("@/integrations/supabase/client", () => {
  const client = {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: { user: { id: "super-1", email: "super@ksw.org" } },
      }),
      onAuthStateChange: vi.fn(() => ({
        data: { subscription: { unsubscribe: vi.fn() } },
      })),
      signOut: vi.fn(),
    },
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn(),
    })),
    removeChannel: vi.fn(),
    from: (...args: [string]) => mocks.from(...args),
    rpc: (...args: [string, Record<string, unknown>]) => mocks.rpc(...args),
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

vi.mock("@/components/LocationPinpointPicker", () => ({
  default: ({ value, onChange }: any) => (
    <div data-testid="mock-location-picker">
      <input
        aria-label="Residential Address"
        value={value.residentialAddress}
        onChange={(e) =>
          onChange({
            residentialAddress: e.target.value,
            latitude: 5.5376,
            longitude: -0.2274,
            placeId: "place-test",
          })
        }
      />
    </div>
  ),
}));

vi.mock("@/components/ui/select", async () => {
  const React = await import("react");

  const collectItems = (node: React.ReactNode): Array<{ value: string; label: string }> => {
    const items: Array<{ value: string; label: string }> = [];
    React.Children.forEach(node, (child: any) => {
      if (!child) return;
      if (child.type && child.type.displayName === "MockSelectItem") {
        items.push({ value: child.props.value, label: String(child.props.children) });
      } else if (child.props && child.props.children) {
        items.push(...collectItems(child.props.children));
      }
    });
    return items;
  };

  return {
    Select: ({ value = "", onValueChange, disabled, children }: any) => {
      const items = collectItems(children);
      return (
        <select
          data-testid="mock-select"
          disabled={disabled}
          value={value}
          onChange={(e) => onValueChange?.(e.target.value)}
        >
          <option value="" disabled>
            Select...
          </option>
          {items.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
      );
    },
    SelectTrigger: ({ children }: any) => <>{children}</>,
    SelectValue: () => null,
    SelectContent: ({ children }: any) => <>{children}</>,
    SelectItem: Object.assign(({ children }: any) => <>{children}</>, {
      displayName: "MockSelectItem",
    }),
  };
});

import Register from "@/pages/Register";
import LiveStream from "@/pages/LiveStream";
import SuperAdminDashboard from "@/pages/SuperAdminDashboard";

describe("Online Attendance, KSW Live Code Check-In, and Super Admin Dashboard", () => {
  beforeEach(() => {
    mocks.rpcCalls.length = 0;
    mocks.fetchCalls.length = 0;
    localStorage.clear();
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/online_attendance")) {
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        mocks.fetchCalls.push({ url, body });
        return new Response(JSON.stringify({ sentToRegistrant: true, sentToAdmins: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;
  });

  it("opens Online Attendance tab on /online-attendance, submits via RPC, dispatches email API, and shows KSW access code", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/online-attendance"]}>
          <Register defaultTab="online" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    expect(await screen.findByText("Online Attendance Registration")).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/Full Name/i), {
      target: { value: "Grace Mensah" },
    });
    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: "grace@example.com" },
    });
    fireEvent.change(screen.getByLabelText(/Contact Number/i), {
      target: { value: "+233240001122" },
    });
    fireEvent.change(screen.getByLabelText(/Social Media Handle/i), {
      target: { value: "gracemensah" },
    });
    fireEvent.change(screen.getByLabelText("Residential Address"), {
      target: { value: "Korle Gonno, Accra" },
    });

    fireEvent.click(screen.getByRole("button", { name: /Register for Online Attendance/i }));

    await waitFor(() => {
      expect(mocks.rpcCalls.some((c) => c.fn === "register_online_participant")).toBe(true);
    });

    const codeDisplay = await screen.findByTestId("generated-ksw-code");
    expect(codeDisplay.textContent).toBe("KSW4829");
    expect(screen.getByText(/Congratulations, Grace Mensah!/i)).toBeTruthy();

    await waitFor(() => {
      expect(mocks.fetchCalls).toHaveLength(1);
    });
    expect(mocks.fetchCalls[0].body).toMatchObject({
      fullName: "Grace Mensah",
      email: "grace@example.com",
      socialHandle: "@gracemensah",
      accessCode: "KSW4829",
    });
    expect(screen.getByTestId("online-email-status").textContent?.trim()).toMatch(/Sent/i);
  });

  it("shows honest Not Sent status with Resend button when /api/online_attendance fails, then updates on retry", async () => {
    let attempt = 0;
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url.includes("/api/online_attendance")) {
        attempt += 1;
        const body = init?.body ? JSON.parse(String(init.body)) : {};
        mocks.fetchCalls.push({ url, body });
        if (attempt === 1) {
          return new Response(
            JSON.stringify({
              sentToRegistrant: false,
              sentToAdmins: false,
              error: "Domain not verified",
            }),
            { status: 502, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify({ sentToRegistrant: true, sentToAdmins: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }) as typeof fetch;

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/online-attendance"]}>
          <Register defaultTab="online" />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Full Name/i), { target: { value: "Grace Mensah" } });
    fireEvent.change(screen.getByLabelText(/Email Address/i), { target: { value: "grace@example.com" } });
    fireEvent.change(screen.getByLabelText(/Contact Number/i), { target: { value: "+233240001122" } });
    fireEvent.change(screen.getByLabelText(/Social Media Handle/i), { target: { value: "gracemensah" } });
    fireEvent.change(screen.getByLabelText("Residential Address"), { target: { value: "Korle Gonno, Accra" } });
    fireEvent.click(screen.getByRole("button", { name: /Register for Online Attendance/i }));

    await screen.findByTestId("generated-ksw-code");
    expect(screen.getByTestId("online-email-status").textContent?.trim()).toMatch(/Not Sent/i);

    fireEvent.click(screen.getByRole("button", { name: /Resend/i }));
    await waitFor(() => {
      expect(screen.getByTestId("online-email-status").textContent?.trim()).toMatch(/^Sent$/i);
    });
    expect(mocks.fetchCalls).toHaveLength(2);
  });

  it("verifies KSW access code on LiveStream without Watching From Platform field and records attendance", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/live?platform=youtube"]}>
          <LiveStream />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Live Broadcast Check-In")).toBeTruthy();
    expect(within(dialog).queryByText(/Watching From Platform/i)).toBeNull();
    expect(dialog.querySelector("#live-stream-platform")).toBeNull();

    const codeInput = within(dialog).getByLabelText(/KSW 4-Digit Code/i);
    fireEvent.change(codeInput, { target: { value: "4829" } });

    const submitBtn = within(dialog).getByRole("button", { name: /Verify Code & Watch Live/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(mocks.rpcCalls.some((c) => c.fn === "verify_online_access_code")).toBe(true);
    });

    const rpcCall = mocks.rpcCalls.find((c) => c.fn === "verify_online_access_code");
    expect(rpcCall?.params).toMatchObject({
      p_access_code: "KSW4829",
      p_platform: "YouTube",
    });

    await waitFor(() => {
      expect(screen.getByText(/Attending as/i)).toBeTruthy();
      expect(screen.getByText(/\(KSW4829\)/)).toBeTruthy();
    });
  });

  it("displays Online Attendance tab, platform counts, and lets Super Admin record a platform participant", async () => {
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

    const onlineTab = await screen.findByRole("button", { name: /Online Attendance/i });
    fireEvent.click(onlineTab);

    expect(await screen.findByText("Online Attendance Registrants")).toBeTruthy();
    expect(screen.getAllByText("KSW4829").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Grace Mensah").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("@kwame_worship")).toBeTruthy();

    const recordBtn = screen.getByRole("button", { name: /Record Platform Participant/i });
    fireEvent.click(recordBtn);

    const modal = await screen.findByRole("dialog");
    fireEvent.change(within(modal).getByPlaceholderText("e.g. Kwame Boateng"), {
      target: { value: "Abena Osei" },
    });
    fireEvent.change(within(modal).getByPlaceholderText("@handle"), {
      target: { value: "@abena_live" },
    });

    const confirmBtn = within(modal).getByRole("button", { name: /^Record Participant$/i });
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(mocks.rpcCalls.some((c) => c.fn === "record_platform_stream_participant")).toBe(true);
    });

    const recordCall = mocks.rpcCalls.find(
      (c) => c.fn === "record_platform_stream_participant",
    );
    expect(recordCall?.params).toMatchObject({
      p_name: "Abena Osei",
      p_platform: "YouTube",
      p_social_handle: "@abena_live",
      p_source_type: "admin_manual",
    });
  });
});
