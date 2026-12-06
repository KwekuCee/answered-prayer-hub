// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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
  const initialMembers = [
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
      program_id: null,
      created_at: "2026-12-01T10:00:00Z",
      inviters: { full_name: "Deacon John" },
    },
    {
      id: "att-2",
      full_name: "Kojo Mensah",
      phone: "0242222222",
      email: "kojo@example.com",
      occupation: "Teacher",
      location: "Accra",
      date_of_birth: null,
      church_id: "church-1",
      inviter_id: "inv-1",
      confirmed: true,
      program_id: null,
      created_at: "2026-12-01T11:00:00Z",
      inviters: { full_name: "Deacon John" },
    },
    {
      id: "att-3",
      full_name: "Abena Osei",
      phone: "0243333333",
      email: "abena@example.com",
      occupation: "Doctor",
      location: "Korle Bu",
      date_of_birth: null,
      church_id: "church-1",
      inviter_id: null,
      confirmed: false,
      program_id: null,
      created_at: "2026-12-01T12:00:00Z",
      inviters: null,
    },
  ];

  let members = initialMembers.map((m) => ({ ...m }));
  const memberUpdates: Array<{ payload: Record<string, unknown>; ids: string[] }> = [];

  const reset = () => {
    members = initialMembers.map((m) => ({ ...m }));
    memberUpdates.length = 0;
  };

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
              confirmed: members.filter((m) => m.confirmed).length,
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
              church_id: "church-1",
              full_name: "Deacon John",
              email: "john@example.com",
              phone: "0240000001",
              invite_count: 2,
              confirmed_count: members.filter((m) => m.inviter_id === "inv-1" && m.confirmed).length,
            },
          ]),
      };
    }
    if (table === "members") {
      return {
        select: () => makeSelectChain(() => members.map((m) => ({ ...m }))),
        update: (payload: Record<string, unknown>) => {
          const filters: { id?: string; church_id?: string; ids?: string[] } = {};
          const builder: any = {
            eq: (col: string, val: string) => {
              if (col === "id") filters.id = val;
              if (col === "church_id") filters.church_id = val;
              return builder;
            },
            in: (col: string, vals: string[]) => {
              if (col === "id") filters.ids = vals;
              return builder;
            },
            then: (resolve: any) => {
              const targetIds = filters.ids ?? (filters.id ? [filters.id] : []);
              members = members.map((m) =>
                targetIds.includes(m.id) ? { ...m, ...payload } : m,
              );
              memberUpdates.push({ payload, ids: targetIds });
              return Promise.resolve({ error: null }).then(resolve);
            },
          };
          return builder;
        },
      };
    }
    return { select: () => makeSelectChain(() => []) };
  });

  return { from, reset, memberUpdates, getMembers: () => members };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "admin-1", email: "admin@ksw.org" } } }),
      signOut: vi.fn(),
    },
    from: (...args: [string]) => mocks.from(...args),
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
  },
}));

vi.mock("@/components/NotificationsMenu", () => ({
  NotificationsMenu: () => null,
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

import ChurchAdminDashboard from "@/pages/ChurchAdminDashboard";

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <ChurchAdminDashboard />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("ChurchAdminDashboard unconfirm attendees actions", () => {
  beforeEach(() => {
    mocks.reset();
    vi.clearAllMocks();
  });

  it("unconfirms a single attendee and unconfirms selected or all confirmed attendees in Manage Attendees", async () => {
    renderDashboard();

    const manageAttendeesTab = await screen.findByRole("button", { name: /Manage Attendees/i });
    fireEvent.click(manageAttendeesTab);

    await screen.findByText("Ama Boateng");

    const unconfirmAmaBtn = screen.getByRole("button", { name: "Unconfirm Ama Boateng" });
    fireEvent.click(unconfirmAmaBtn);

    await waitFor(() => {
      expect(mocks.memberUpdates.some((u) => u.ids.includes("att-1") && u.payload.confirmed === false)).toBe(true);
    });

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Confirm Ama Boateng" })).toBeInTheDocument();
    });

    // Select Kojo Mensah (confirmed) and click Unconfirm Selected (1)
    const kojoCheckbox = screen.getByRole("checkbox", { name: "Select Kojo Mensah" });
    fireEvent.click(kojoCheckbox);

    const unconfirmSelectedBtn = await screen.findByRole("button", { name: /Unconfirm Selected \(1\)/i });
    fireEvent.click(unconfirmSelectedBtn);

    await waitFor(() => {
      expect(mocks.memberUpdates.some((u) => u.ids.includes("att-2") && u.payload.confirmed === false)).toBe(true);
    });

    // Confirm Ama again, then test Unconfirm All Confirmed
    fireEvent.click(await screen.findByRole("button", { name: "Confirm Ama Boateng" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Unconfirm Ama Boateng" })).toBeInTheDocument();
    });

    const unconfirmAllBtn = screen.getByRole("button", { name: /Unconfirm All Confirmed/i });
    expect(unconfirmAllBtn).not.toBeDisabled();
    fireEvent.click(unconfirmAllBtn);

    await waitFor(() => {
      expect(mocks.getMembers().every((m) => !m.confirmed)).toBe(true);
    });
  });

  it("provides Unconfirm row, Unconfirm Selected, and Unconfirm All Confirmed buttons in an inviter's attendee list", async () => {
    renderDashboard();

    const manageInvitersTab = await screen.findByRole("button", { name: /Manage Inviters/i });
    fireEvent.click(manageInvitersTab);

    const inviterCell = await screen.findByText("Deacon John");
    fireEvent.click(inviterCell);

    await screen.findByText(/Deacon John's Attendees/i);
    expect(screen.getByRole("button", { name: "Unconfirm Ama Boateng" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unconfirm Kojo Mensah" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("checkbox", { name: "Select Ama Boateng" }));
    const unconfirmSelectedBtn = await screen.findByRole("button", { name: /Unconfirm Selected \(1\)/i });
    fireEvent.click(unconfirmSelectedBtn);

    await waitFor(() => {
      expect(mocks.memberUpdates.some((u) => u.ids.includes("att-1") && u.payload.confirmed === false)).toBe(true);
    });

    const unconfirmAllBtn = await screen.findByRole("button", { name: /Unconfirm All Confirmed/i });
    fireEvent.click(unconfirmAllBtn);

    await waitFor(() => {
      expect(mocks.getMembers().filter((m) => m.inviter_id === "inv-1").every((m) => !m.confirmed)).toBe(true);
    });
  });
});
