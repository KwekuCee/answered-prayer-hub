// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

const mocks = vi.hoisted(() => {
  const alertCalls: any[] = [];
  const welcomeCalls: any[] = [];

  const churches = [{ id: "church-1", name: "Grace Sanctuary", is_external: false }];
  const inviters = [
    { id: "inv-1", full_name: "Pastor Yaw", church_id: "church-1", church_name: "Grace Sanctuary" },
  ];

  const rpc = vi.fn(async (fn: string) => {
    if (fn === "list_public_churches") return { data: churches, error: null };
    if (fn === "list_public_inviters") return { data: inviters, error: null };
    if (fn === "register_member") return { data: "member-123", error: null };
    if (fn === "register_members_batch") {
      return {
        data: { insertedCount: 2, skippedDuplicatesCount: 0, memberIds: ["m-1", "m-2"] },
        error: null,
      };
    }
    return { data: null, error: null };
  });

  return {
    alertCalls,
    welcomeCalls,
    rpc,
  };
});

vi.mock("@/integrations/supabase/client", () => {
  const client = {
    rpc: (...args: [string]) => mocks.rpc(...args),
    functions: {
      invoke: vi.fn().mockResolvedValue({ data: null, error: null }),
    },
  };
  return {
    supabase: client,
    rawSupabase: client,
  };
});

vi.mock("qrcode.react", () => ({
  QRCodeCanvas: () => <div data-testid="qr-canvas" />,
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
          <option value="" disabled>Select...</option>
          {items.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
      );
    },
    SelectTrigger: ({ "aria-label": ariaLabel, children }: any) => (
      <span data-label={ariaLabel}>{children}</span>
    ),
    SelectValue: () => null,
    SelectContent: ({ children }: any) => <>{children}</>,
    SelectItem: Object.assign(({ children }: any) => <>{children}</>, {
      displayName: "MockSelectItem",
    }),
  };
});

import RegistrationForm from "@/components/RegistrationForm";

describe("RegistrationForm church admin email alerts", () => {
  beforeEach(() => {
    mocks.alertCalls.length = 0;
    mocks.welcomeCalls.length = 0;
    localStorage.clear();

    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : {};
      if (url.includes("/api/alerts")) {
        mocks.alertCalls.push(body);
        return new Response(JSON.stringify({ sent: true, sentCount: 1, recipientsCount: 1 }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/api/send_prayer_mail")) {
        mocks.welcomeCalls.push(body);
        return new Response(JSON.stringify({ sent: true, id: "re_1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
  });

  it("dispatches /api/alerts to the selected church on single attendee registration", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <RegistrationForm />
      </QueryClientProvider>,
    );

    fireEvent.change(screen.getByLabelText(/Full Name \*/i), { target: { value: "Ama Mensah" } });
    fireEvent.change(screen.getByLabelText(/Email/i), { target: { value: "ama@example.com" } });
    fireEvent.change(screen.getByLabelText(/Phone \*/i), { target: { value: "+233240001122" } });

    const selects = await screen.findAllByTestId("mock-select");
    // Selects: birthMonth (0), birthDay (1), churchId (2), inviterId (3)
    await waitFor(() => {
      expect(selects[2].querySelectorAll("option").length).toBeGreaterThan(1);
    });
    fireEvent.change(selects[2], { target: { value: "church-1" } });
    fireEvent.change(selects[3], { target: { value: "inv-1" } });

    fireEvent.click(screen.getByTestId("submit-registration-btn"));

    await waitFor(() => {
      expect(mocks.alertCalls).toHaveLength(1);
    });
    expect(mocks.alertCalls[0]).toMatchObject({
      churchId: "church-1",
      churchName: "Grace Sanctuary",
      inviterId: "inv-1",
      inviterName: "Pastor Yaw",
      attendees: [{ fullName: "Ama Mensah", phone: "+233240001122" }],
    });
    expect(mocks.welcomeCalls).toHaveLength(1);
    expect(mocks.welcomeCalls[0].to).toEqual(["ama@example.com"]);
  });

  it("dispatches /api/alerts for phonebook batch attendee import", async () => {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <RegistrationForm />
      </QueryClientProvider>,
    );

    fireEvent.click(screen.getByTestId("import-phonebook-btn"));
    fireEvent.change(screen.getByTestId("paste-contacts-textarea"), {
      target: { value: "Kwame Boateng, +233241111111\nEfua Asante, +233242222222" },
    });
    fireEvent.click(screen.getByTestId("add-pasted-contacts-btn"));
    fireEvent.click(screen.getByTestId("phonebook-dialog-done-btn"));

    const selects = await screen.findAllByTestId("mock-select");
    // In batch mode birthday selects are replaced, so churchId is 0 and inviterId is 1
    await waitFor(() => {
      expect(selects[0].querySelectorAll("option").length).toBeGreaterThan(1);
    });
    fireEvent.change(selects[0], { target: { value: "church-1" } });
    fireEvent.change(selects[1], { target: { value: "self" } });

    fireEvent.click(screen.getByTestId("submit-registration-btn"));

    await waitFor(() => {
      expect(mocks.alertCalls).toHaveLength(1);
    });
    expect(mocks.alertCalls[0]).toMatchObject({
      churchId: "church-1",
      churchName: "Grace Sanctuary",
      inviterId: null,
      inviterName: "Self-Invite",
      attendees: [
        { fullName: "Kwame Boateng", phone: "+233241111111" },
        { fullName: "Efua Asante", phone: "+233242222222" },
      ],
    });
  });
});
