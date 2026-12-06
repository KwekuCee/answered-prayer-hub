// @vitest-environment jsdom
import React from "react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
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
  const memberUpdateCalls: Array<{ payload: any; id: string }> = [];
  const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
  let updateResult: { data: any; error: any } = {
    data: { id: "att-1", church_id: "church-b", inviter_id: "inv-b1" },
    error: null,
  };

  const fixtures = {
    churches: [
      { id: "church-a", name: "Korle Bu Central", target: 100, confirmed: 10, is_external: false, created_at: "2026-01-01" },
      { id: "church-b", name: "Dansoman Youth", target: 100, confirmed: 5, is_external: false, created_at: "2026-01-01" },
    ],
    inviters: [
      { id: "inv-a1", full_name: "Alpha Inviter", church_id: "church-a", phone: "0241111111", email: "a1@example.com", invite_count: 1, confirmed_count: 1, churches: { name: "Korle Bu Central" } },
      { id: "inv-b1", full_name: "Beta Inviter One", church_id: "church-b", phone: "0242222222", email: "b1@example.com", invite_count: 0, confirmed_count: 0, churches: { name: "Dansoman Youth" } },
      { id: "inv-b2", full_name: "Beta Inviter Two", church_id: "church-b", phone: "0243333333", email: "b2@example.com", invite_count: 0, confirmed_count: 0, churches: { name: "Dansoman Youth" } },
    ],
    members: [
      {
        id: "att-1",
        full_name: "Kojo Mensah",
        phone: "0550009999",
        email: "kojo@example.com",
        occupation: "Nurse",
        location: "Accra",
        date_of_birth: null,
        church_id: "church-a",
        inviter_id: "inv-a1",
        confirmed: false,
        category: "general",
        program_id: null,
        created_at: "2026-03-01T10:00:00Z",
        inviters: { full_name: "Alpha Inviter" },
        churches: { id: "church-a", name: "Korle Bu Central", is_external: false, privacy_mode: "open" },
      },
    ],
    profiles: [
      {
        id: "prof-super",
        user_id: "super-1",
        full_name: "Primary Super Admin",
        email: "super@ksw.org",
        church_id: null,
        churches: null,
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        id: "prof-admin-2",
        user_id: "admin-2",
        full_name: "Dansoman Church Admin",
        email: "dansoman.admin@ksw.org",
        church_id: "church-b",
        churches: { name: "Dansoman Youth" },
        created_at: "2026-01-02T00:00:00Z",
      },
    ],
  };

  const makeSelectChain = (rows: any[], singleObj?: any) => {
    const chain: any = {
      data: rows,
      error: null,
      count: rows.length,
      eq: () => chain,
      in: () => chain,
      order: () => chain,
      range: () => Promise.resolve({ data: rows, error: null, count: rows.length }),
      limit: () => Promise.resolve({ data: rows, error: null }),
      single: () => Promise.resolve({ data: singleObj ?? rows[0] ?? null, error: null }),
      maybeSingle: () => Promise.resolve({ data: singleObj ?? rows[0] ?? null, error: null }),
      then: (resolve: any) => Promise.resolve({ data: rows, error: null, count: rows.length }).then(resolve),
    };
    return chain;
  };

  const rpc = vi.fn(async (fn: string, params: Record<string, unknown>) => {
    rpcCalls.push({ fn, params });
    return { data: true, error: null };
  });

  const from = vi.fn((table: string) => {
    if (table === "user_roles") {
      return {
        select: () =>
          makeSelectChain([
            { user_id: "super-1", role: "super_admin" },
            { user_id: "admin-2", role: "church_admin" },
          ]),
      };
    }
    if (table === "profiles") {
      return {
        select: () => makeSelectChain(fixtures.profiles),
      };
    }
    if (table === "members") {
      return {
        select: () => makeSelectChain(fixtures.members),
        update: (payload: any) => ({
          eq: (_col: string, id: string) => {
            memberUpdateCalls.push({ payload, id });
            return {
              select: () => ({
                maybeSingle: () => Promise.resolve(updateResult),
              }),
            };
          },
        }),
      };
    }
    if (table === "inviters") {
      return { select: () => makeSelectChain(fixtures.inviters) };
    }
    if (table === "churches") {
      return { select: () => makeSelectChain(fixtures.churches) };
    }
    if (table === "live_stream_settings") {
      return { select: () => makeSelectChain([], { id: "ls-1", is_active: false, stream_url: "" }) };
    }
    return { select: () => makeSelectChain([]) };
  });

  return {
    from,
    rpc,
    rpcCalls,
    memberUpdateCalls,
    setUpdateResult: (next: { data: any; error: any }) => {
      updateResult = next;
    },
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: "super-1", email: "super@ksw.org" } } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signOut: vi.fn(),
    },
    channel: vi.fn(() => ({
      on: vi.fn().mockReturnThis(),
      subscribe: vi.fn(),
    })),
    removeChannel: vi.fn(),
    from: (...args: [string]) => mocks.from(...args),
    rpc: (...args: [string, Record<string, unknown>]) => mocks.rpc(...args),
  },
}));

vi.mock("@/components/NotificationsMenu", () => ({
  NotificationsMenu: () => null,
}));

vi.mock("@/components/ui/select", async () => {
  const React = await import("react");
  const SelectContext = React.createContext<{ value: string; onValueChange?: (v: string) => void; disabled?: boolean }>({
    value: "",
  });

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
        <SelectContext.Provider value={{ value, onValueChange, disabled }}>
          <select
            aria-label={items.map((i) => i.value).join(",")}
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
        </SelectContext.Provider>
      );
    },
    SelectTrigger: ({ children }: any) => <>{children}</>,
    SelectValue: () => null,
    SelectContent: ({ children }: any) => <>{children}</>,
    SelectItem: Object.assign(({ children }: any) => <>{children}</>, { displayName: "MockSelectItem" }),
  };
});

import SuperAdminDashboard from "@/pages/SuperAdminDashboard";

describe("SuperAdminDashboard attendee edit & church/inviter assignment", () => {
  beforeEach(() => {
    mocks.memberUpdateCalls.length = 0;
    mocks.rpcCalls.length = 0;
    mocks.setUpdateResult({
      data: { id: "att-1", church_id: "church-b", inviter_id: "inv-b1" },
      error: null,
    });
  });

  it("opens the Edit Attendee dialog, filters inviters by the selected church, and saves to the database", async () => {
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

    const attendeesTab = await screen.findByRole("button", { name: /Manage Attendees/i });
    fireEvent.click(attendeesTab);

    const editBtn = await screen.findByRole("button", { name: "Edit Kojo Mensah" });
    fireEvent.click(editBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Edit Attendee Details")).toBeTruthy();

    const selects = within(dialog).getAllByTestId("mock-select") as HTMLSelectElement[];
    const churchSelect = selects[0];
    const inviterSelect = selects[1];

    // Initially scoped to Church A
    expect(Array.from(inviterSelect.options).map((o) => o.value)).toEqual(["", "none", "inv-a1"]);
    expect(inviterSelect.value).toBe("inv-a1");

    // Reassign to Church B -> inviter resets to "none" and options switch to Church B's inviters
    fireEvent.change(churchSelect, { target: { value: "church-b" } });

    await waitFor(() => {
      expect(inviterSelect.value).toBe("none");
    });
    expect(Array.from(inviterSelect.options).map((o) => o.value)).toEqual([
      "",
      "none",
      "inv-b1",
      "inv-b2",
    ]);

    // Select an inviter inside Church B
    fireEvent.change(inviterSelect, { target: { value: "inv-b1" } });

    const saveBtn = screen.getByRole("button", { name: /Save Changes/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(mocks.memberUpdateCalls).toHaveLength(1);
    });

    expect(mocks.memberUpdateCalls[0]).toEqual({
      id: "att-1",
      payload: {
        full_name: "Kojo Mensah",
        phone: "0550009999",
        email: "kojo@example.com",
        occupation: "Nurse",
        location: "Accra",
        date_of_birth: null,
        church_id: "church-b",
        inviter_id: "inv-b1",
      },
    });
  });

  it("allows deleting another administrator from System Admins while protecting the active self account", async () => {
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

    const adminsTab = await screen.findByRole("button", { name: /System Admins/i });
    fireEvent.click(adminsTab);

    const selfDeleteBtn = await screen.findByRole("button", {
      name: "Delete admin Primary Super Admin",
    });
    expect((selfDeleteBtn as HTMLButtonElement).disabled).toBe(true);

    const targetDeleteBtn = screen.getByRole("button", {
      name: "Delete admin Dansoman Church Admin",
    });
    expect((targetDeleteBtn as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(targetDeleteBtn);

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Delete Administrator")).toBeTruthy();
    expect(within(dialog).getByText("dansoman.admin@ksw.org")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: /Confirm Delete Admin/i }));

    await waitFor(() => {
      expect(mocks.rpcCalls).toContainEqual({
        fn: "delete_admin_user",
        params: { target_user_id: "admin-2" },
      });
    });
  });
});
