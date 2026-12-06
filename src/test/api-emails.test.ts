import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Readable } from "node:stream";

const mocks = vi.hoisted(() => {
  const sentEmails: Array<{ payload: any; options?: any }> = [];
  let resendError: { message: string; statusCode?: number } | null = null;
  let idSeq = 0;

  return {
    sentEmails,
    setResendError: (err: { message: string; statusCode?: number } | null) => {
      resendError = err;
    },
    sendEmail: vi.fn(async (payload: any, options?: any) => {
      sentEmails.push({ payload, options });
      if (resendError) {
        return { data: null, error: resendError };
      }
      idSeq += 1;
      return { data: { id: `re_msg_${idSeq}` }, error: null };
    }),
  };
});

vi.mock("resend", () => {
  class MockResend {
    emails = {
      send: (payload: any, options?: any) => mocks.sendEmail(payload, options),
    };
  }
  return { Resend: MockResend };
});

import onlineAttendanceHandler from "../../api/online_attendance";
import alertsHandler from "../../api/alerts";
import onlineRemindersHandler from "../../api/online_reminders";

function makeReq(opts: {
  method?: string;
  url?: string;
  headers?: Record<string, string>;
  body?: unknown;
}) {
  const req = Readable.from([]) as any;
  req.method = opts.method ?? "POST";
  req.url = opts.url ?? "/";
  req.headers = opts.headers ?? {};
  req.body = opts.body;
  return req;
}

function makeRes() {
  let statusCode = 200;
  let jsonBody: any = null;
  const headers: Record<string, string> = {};
  const res: any = {
    setHeader(k: string, v: string) {
      headers[k.toLowerCase()] = v;
    },
    status(code: number) {
      statusCode = code;
      return res;
    },
    json(payload: unknown) {
      jsonBody = payload;
    },
    end(raw?: string) {
      if (raw) {
        try {
          jsonBody = JSON.parse(raw);
        } catch {
          jsonBody = raw;
        }
      }
    },
    get statusCode() {
      return statusCode;
    },
    set statusCode(code: number) {
      statusCode = code;
    },
    get body() {
      return jsonBody;
    },
    headers,
  };
  return res;
}

describe("Vercel Resend API handlers", () => {
  const originalEnv = { ...process.env };
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    mocks.sentEmails.length = 0;
    mocks.sendEmail.mockClear();
    mocks.setResendError(null);
    process.env.RESEND_API_KEY = "re_test_123";
    process.env.RESEND_FROM_EMAIL = '"Korle Bu <noreply@korlebustandsinworship.org>"';
    process.env.SUPABASE_URL = "https://example.supabase.co";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "srv_test_key";
    process.env.CRON_SECRET = "cron_secret_test";
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    globalThis.fetch = originalFetch;
  });

  it("sends both confirmation email and admin alert via Resend on /api/online_attendance", async () => {
    const req = makeReq({
      method: "POST",
      headers: { host: "korlebustandsinworship.org" },
      body: {
        fullName: "Grace Mensah",
        email: "grace@example.com",
        phone: "+233240001122",
        residentialAddress: "Korle Gonno, Accra",
        socialPlatform: "Telegram",
        socialHandle: "@gracemensah",
        preferredStreamPlatform: "YouTube",
        accessCode: "KSW4829",
      },
    });
    const res = makeRes();

    await onlineAttendanceHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      sentToRegistrant: true,
      sentToAdmins: true,
      registrantEmailId: "re_msg_1",
      adminEmailId: "re_msg_2",
    });
    expect(mocks.sentEmails).toHaveLength(2);
    expect(mocks.sentEmails[0].payload.to).toEqual(["grace@example.com"]);
    expect(mocks.sentEmails[0].payload.from).toBe("Korle Bu <noreply@korlebustandsinworship.org>");
    expect(mocks.sentEmails[0].payload.subject).toContain("KSW4829");
    expect(mocks.sentEmails[1].payload.to).toEqual([
      "essilfiem3@gmail.com",
      "semefatetteh@gmail.com",
    ]);
  });

  it("reports failure accurately when Resend rejects /api/online_attendance", async () => {
    mocks.setResendError({ message: "Sandbox domain restricted", statusCode: 403 });
    const req = makeReq({
      method: "POST",
      body: {
        fullName: "Grace Mensah",
        email: "grace@example.com",
        phone: "+233240001122",
        residentialAddress: "Accra",
        socialPlatform: "YouTube",
        socialHandle: "@grace",
        accessCode: "KSW4829",
      },
    });
    const res = makeRes();

    await onlineAttendanceHandler(req, res);

    expect(res.statusCode).toBe(502);
    expect(res.body).toMatchObject({
      sentToRegistrant: false,
      sentToAdmins: false,
      error: "Sandbox domain restricted",
    });
  });

  it("resolves registered church admin emails (including auth fallback) and sends alert via /api/alerts", async () => {
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/rest/v1/churches")) {
        return new Response(
          JSON.stringify([
            {
              id: "church-1",
              name: "Grace Sanctuary",
              pastor_email: "pastor@gracesanctuary.org",
              pastor_name: "Rev. Boateng",
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/rest/v1/profiles")) {
        return new Response(
          JSON.stringify([
            {
              user_id: "admin-1",
              email: null,
              full_name: "Deaconess Esi",
              church_id: "church-1",
            },
            {
              user_id: "super-1",
              email: "super@ksw.org",
              full_name: "Super Admin",
              church_id: "church-1",
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/rest/v1/user_roles")) {
        return new Response(
          JSON.stringify([{ user_id: "admin-1", role: "church_admin" }]),
          { status: 200 },
        );
      }
      if (url.includes("/auth/v1/admin/users/admin-1")) {
        return new Response(JSON.stringify({ email: "esi.admin@gracesanctuary.org" }), {
          status: 200,
        });
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const req = makeReq({
      method: "POST",
      body: {
        churchId: "church-1",
        churchName: "Grace Sanctuary",
        inviterName: "Kwame Mensah",
        attendees: [{ fullName: "Akua Asante", phone: "+233241234567" }],
      },
    });
    const res = makeRes();

    await alertsHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      sent: true,
      sentCount: 2,
      recipientsCount: 2,
      churchName: "Grace Sanctuary",
    });

    const recipientLists = mocks.sentEmails.map((m) => m.payload.to);
    expect(recipientLists).toEqual([
      ["esi.admin@gracesanctuary.org"],
      ["pastor@gracesanctuary.org"],
    ]);
    expect(mocks.sentEmails[0].payload.html).toContain("Akua Asante");
  });

  it("rejects unauthorized requests to /api/online_reminders and sends milestone emails with deduplication", async () => {
    const unauthorizedRes = makeRes();
    await onlineRemindersHandler(makeReq({ method: "GET" }), unauthorizedRes);
    expect(unauthorizedRes.statusCode).toBe(401);

    const insertedLogs: any[] = [];
    globalThis.fetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/rest/v1/programs")) {
        return new Response(JSON.stringify([{ start_date: "2026-12-18" }]), { status: 200 });
      }
      if (url.includes("/rest/v1/online_registrants")) {
        return new Response(
          JSON.stringify([
            {
              id: "reg-already",
              full_name: "Already Notified",
              email: "already@example.com",
              access_code: "KSW1111",
              confirmed: true,
            },
            {
              id: "reg-due",
              full_name: "Grace Mensah",
              email: "grace@example.com",
              access_code: "KSW4829",
              confirmed: true,
            },
          ]),
          { status: 200 },
        );
      }
      if (url.includes("/rest/v1/online_reminder_logs") && (!init?.method || init.method === "GET")) {
        return new Response(JSON.stringify([{ registrant_id: "reg-already" }]), {
          status: 200,
        });
      }
      if (url.includes("/rest/v1/online_reminder_logs") && init?.method === "POST") {
        insertedLogs.push(JSON.parse(String(init.body)));
        return new Response("", { status: 201 });
      }
      return new Response("[]", { status: 200 });
    }) as typeof fetch;

    const req = makeReq({
      method: "GET",
      url: "/api/online_reminders?forceDays=6",
      headers: {
        authorization: "Bearer cron_secret_test",
        host: "korlebustandsinworship.org",
      },
    });
    const res = makeRes();

    await onlineRemindersHandler(req, res);

    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      ok: true,
      mode: "cron",
      programDateYmd: "2026-12-18",
      milestoneDays: 6,
      totalConfirmed: 2,
      sentCount: 1,
      skippedAlreadySent: 1,
      failedCount: 0,
    });
    expect(mocks.sentEmails).toHaveLength(1);
    expect(mocks.sentEmails[0].payload.to).toEqual(["grace@example.com"]);
    expect(mocks.sentEmails[0].payload.subject).toContain("6 Days Left!");
    expect(mocks.sentEmails[0].payload.subject).toContain("KSW4829");
    expect(mocks.sentEmails[0].payload.html).toContain("Verify Code &amp; Watch Live");
    expect(insertedLogs).toHaveLength(1);
    expect(insertedLogs[0]).toMatchObject({
      registrant_id: "reg-due",
      milestone_days: 6,
      program_date: "2026-12-18",
      access_code: "KSW4829",
    });
  });
});
