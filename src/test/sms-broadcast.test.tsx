// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { SmsBroadcastDialog } from "@/components/admin/SmsBroadcastDialog";
import { MigrateToOnlineDialog } from "@/components/admin/MigrateToOnlineDialog";
import ChurchAdminDashboard from "@/pages/ChurchAdminDashboard";

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const mocks = vi.hoisted(() => {
  const members = [
    {
      id: "att-1",
      full_name: "Ama Boateng",
      phone: "0241111111",
      email: "ama@example.com",
      occupation: "Nurse",
      location: "Accra",
      date_of_birth: null,
      church_id: "church-1",
      inviter_id: "inv-1",
      confirmed: true,
      category: "general",
      program_id: null,
      created_at: "2026-12-01T10:00:00Z",
      inviters: { full_name: "Deacon John" },
      churches: { name: "Korle Bu Central", is_external: false },
    },
    {
      id: "att-2",
      full_name: "Kojo Mensah",
      phone: "+233202222222",
      email: "kojo@example.com",
      occupation: "Minister",
      location: "Tema",
      date_of_birth: null,
      church_id: "church-1",
      inviter_id: null,
      confirmed: true,
      category: "dignitary",
      program_id: null,
      created_at: "2026-12-01T11:00:00Z",
      inviters: null,
      churches: { name: "Korle Bu Central", is_external: false },
    },
    {
      id: "att-3",
      full_name: "Invalid Contact",
      phone: "123",
      email: null,
      occupation: null,
      location: "Accra",
      date_of_birth: null,
      church_id: "church-1",
      inviter_id: null,
      confirmed: false,
      category: "general",
      program_id: null,
      created_at: "2026-12-01T12:00:00Z",
      inviters: null,
      churches: { name: "External Hub", is_external: true },
    },
  ];

  const makeSelectChain = (getRows: () => any[]) => {
    const chain: any = {
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      range: () => {
        const rows = getRows();
        return Promise.resolve({ data: rows, error: null, count: rows.length });
      },
      limit: () => Promise.resolve({ data: getRows(), error: null }),
      maybeSingle: () => Promise.resolve({ data: getRows()[0] ?? null, error: null }),
      single: () => Promise.resolve({ data: getRows()[0] ?? null, error: null }),
      then: (resolve: any) => {
        const rows = getRows();
        return Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve);
      },
    };
    return chain;
  };

  const from = vi.fn((table: string) => {
    if (table === "user_roles") {
      return {
        select: () => makeSelectChain(() => [{ user_id: "admin-1", role: "church_admin" }]),
      };
    }
    if (table === "profiles") {
      return {
        select: () => makeSelectChain(() => [{ user_id: "admin-1", church_id: "church-1" }]),
      };
    }
    if (table === "churches") {
      return {
        select: () =>
          makeSelectChain(() => [
            {
              id: "church-1",
              name: "Korle Bu Central",
              target: 100,
              confirmed: 2,
              is_external: false,
              privacy_mode: "open",
              created_at: "2026-01-01T00:00:00Z",
            },
          ]),
      };
    }
    if (table === "inviters") {
      return {
        select: () =>
          makeSelectChain(() => [
            {
              id: "inv-1",
              full_name: "Deacon John",
              phone: "0249999999",
              email: "deacon@example.com",
              church_id: "church-1",
              total_invited: 1,
            },
          ]),
      };
    }
    if (table === "programs") {
      return {
        select: () => makeSelectChain(() => []),
      };
    }
    if (table === "live_stream_settings") {
      return {
        select: () =>
          makeSelectChain(() => [
            {
              id: "ls-1",
              stream_url: "https://youtube.com/live/ksw2026",
              is_active: true,
            },
          ]),
      };
    }
    if (table === "members") {
      return {
        select: () => makeSelectChain(() => members),
      };
    }
    return {
      select: () => makeSelectChain(() => []),
    };
  });

  const supabase = {
    auth: {
      getUser: vi.fn(async () => ({
        data: { user: { id: "admin-1", email: "admin@ksw.org" } },
        error: null,
      })),
      getSession: vi.fn(async () => ({
        data: { session: { access_token: "test-jwt-token" } },
        error: null,
      })),
      signOut: vi.fn(async () => ({ error: null })),
    },
    from,
    rpc: vi.fn(async () => ({ data: [], error: null })),
  };

  return { members, supabase };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: mocks.supabase,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe("BMS SMS Broadcast & Attendee-to-Online Migration", () => {
  const fetchSpy = vi.fn();

  beforeEach(() => {
    fetchSpy.mockReset();
    vi.stubGlobal("fetch", fetchSpy);
    if (!URL.createObjectURL) {
      Object.defineProperty(URL, "createObjectURL", { value: vi.fn(() => "blob:test"), writable: true });
    } else {
      vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
    }
    if (!URL.revokeObjectURL) {
      Object.defineProperty(URL, "revokeObjectURL", { value: vi.fn(), writable: true });
    } else {
      vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders SMS Broadcast dialog with KSW2026 Sender ID, sends test SMS, and dispatches campaign with live report", async () => {
    fetchSpy.mockImplementation(async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (body.action === "test_send") {
        return new Response(
          JSON.stringify({
            ok: true,
            senderId: "KSW2026",
            phoneE164: "+233241111111",
            messageId: "bms-test-1",
          }),
          { status: 200 },
        );
      }
      if (body.action === "start_broadcast") {
        return new Response(
          JSON.stringify({
            ok: true,
            broadcast: {
              id: "bc-sms-1",
              title: body.title,
              target_link: body.targetLink,
              sender_id: "KSW2026",
              provider: "bms_sms",
              total_recipients: 2,
              successful_count: 1,
              failed_count: 1,
              status: "completed",
              created_at: "2026-12-13T10:00:00Z",
            },
            messages: [
              {
                id: "msg-1",
                attendee_id: "att-1",
                attendee_name: "Ama Boateng",
                phone_raw: "0241111111",
                phone_e164: "+233241111111",
                rendered_message: "Hello Ama",
                status: "sent",
                provider_message_id: "bms-1",
                error_message: null,
              },
              {
                id: "msg-2",
                attendee_id: "att-3",
                attendee_name: "Invalid Contact",
                phone_raw: "123",
                phone_e164: "",
                rendered_message: "",
                status: "failed",
                provider_message_id: null,
                error_message: "Invalid Phone",
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true, broadcasts: [] }), { status: 200 });
    });

    render(
      <SmsBroadcastDialog
        open={true}
        onOpenChange={vi.fn()}
        scope="super_admin"
        attendees={mocks.members}
        filteredAttendees={mocks.members}
        selectedAttendeeIds={["att-1", "att-3"]}
        defaultStreamUrl="https://youtube.com/live/ksw2026"
      />,
    );

    expect(screen.getByText(/SMS Alert Broadcast \(BMS\)/i)).toBeTruthy();
    expect(screen.getByText(/Sender ID: KSW2026/i)).toBeTruthy();
    expect(screen.getByText(/FROM: KSW2026/i)).toBeTruthy();

    // Send Test SMS
    const testPhoneInput = screen.getByLabelText(/Send Single Test SMS Before Broadcast/i);
    fireEvent.change(testPhoneInput, { target: { value: "0241111111" } });
    fireEvent.click(screen.getByRole("button", { name: /Test Send/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Test SMS delivered to \+233241111111 from Sender ID KSW2026/i),
      ).toBeTruthy();
    });

    // Review & Confirm Broadcast
    fireEvent.click(screen.getByRole("button", { name: /Review & Send SMS/i }));
    await waitFor(() => {
      expect(screen.getByText(/Confirm BMS SMS Broadcast/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Confirm & Send SMS/i }));

    await waitFor(() => {
      expect(screen.getByText(/SMS Dispatch Progress/i)).toBeTruthy();
      expect(screen.getByText("100%")).toBeTruthy();
      expect(screen.getByText(/Invalid Phone/i)).toBeTruthy();
    });
  });

  it("migrates an attendee to the online list with a KSWXXXX access code and sends KSW2026 SMS", async () => {
    const onMigrated = vi.fn();

    fetchSpy.mockImplementation(async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      expect(body.action).toBe("migrate_to_online");
      expect(body.attendeeIds).toEqual(["att-1"]);
      expect(body.removeFromMembers).toBe(true);

      return new Response(
        JSON.stringify({
          ok: true,
          senderId: "KSW2026",
          migratedCount: 1,
          smsSentCount: 1,
          results: [
            {
              attendeeId: "att-1",
              fullName: "Ama Boateng",
              phoneRaw: "0241111111",
              phoneE164: "+233241111111",
              accessCode: "KSW4821",
              onlineRegistrantId: "onl-1",
              smsSent: true,
              removedFromMembers: true,
            },
          ],
        }),
        { status: 200 },
      );
    });

    render(
      <MigrateToOnlineDialog
        open={true}
        onOpenChange={vi.fn()}
        attendees={[mocks.members[0]]}
        defaultStreamUrl="https://youtube.com/live/ksw2026"
        onMigrated={onMigrated}
      />,
    );

    expect(screen.getByText(/Migrate to Online Attendance & Send Access Code SMS/i)).toBeTruthy();
    expect(screen.getByText(/PREVIEW · FROM KSW2026/i)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Migrate & Send Access Code SMS \(1\)/i }));

    await waitFor(() => {
      expect(screen.getByText("KSW4821")).toBeTruthy();
      expect(screen.getByText(/SMS Sent \(KSW2026\)/i)).toBeTruthy();
      expect(screen.getByText(/Moved from Church List/i)).toBeTruthy();
    });

    expect(onMigrated).toHaveBeenCalledTimes(1);
  });

  it("exposes SMS Broadcast and per-row Migrate to Online actions inside ChurchAdminDashboard", async () => {
    fetchSpy.mockImplementation(async (_url: string, init?: RequestInit) => {
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (body.action === "migrate_to_online") {
        return new Response(
          JSON.stringify({
            ok: true,
            senderId: "KSW2026",
            migratedCount: 1,
            smsSentCount: 1,
            results: [
              {
                attendeeId: "att-1",
                fullName: "Ama Boateng",
                phoneRaw: "0241111111",
                phoneE164: "+233241111111",
                accessCode: "KSW9014",
                onlineRegistrantId: "onl-2",
                smsSent: true,
                removedFromMembers: true,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ ok: true, broadcasts: [] }), { status: 200 });
    });

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <ChurchAdminDashboard />
        </MemoryRouter>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Korle Bu Central")).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Manage Attendees/i }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /SMS Broadcast/i })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Migrate Ama Boateng to online" })).toBeTruthy();
    });

    // Trigger single-row migration dialog
    fireEvent.click(screen.getByRole("button", { name: "Migrate Ama Boateng to online" }));

    await waitFor(() => {
      expect(screen.getByText(/Migrate to Online Attendance & Send Access Code SMS/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Migrate & Send Access Code SMS \(1\)/i }));

    await waitFor(() => {
      expect(screen.getByText("KSW9014")).toBeTruthy();
      expect(screen.getByText(/SMS Sent \(KSW2026\)/i)).toBeTruthy();
    });
  });
});
