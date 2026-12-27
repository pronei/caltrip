import { describe, expect, it, vi } from "vitest";
import { deleteReminder, fetchPushKey, putReminder, type ReminderRequest } from "../src/live/reminders.ts";

// Made up for the test.
const request: ReminderRequest = {
  subscription: { endpoint: "https://push.example/abc", keys: { p256dh: "p", auth: "a" } },
  kind: "depart", operator: "caltrain", trip: "526", stop: "san-francisco", scheduledAt: "2026-12-28T18:20:00-08:00", leadMinutes: 10,
};
const receipt = { id: "abcdefghijklmnopqrstuv", fireAt: "2026-12-28T18:10:00-08:00", basis: "timetable", expiresAt: "2026-12-28T18:35:00-08:00" };
const answers = (status: number, body?: unknown, headers?: Record<string, string>) => vi.fn<typeof fetch>(async () => new Response(body === undefined ? null : typeof body === "string" ? body : JSON.stringify(body), { status, headers }));
const at = (fetch: typeof globalThis.fetch) => ({ baseUrl: "https://live.example/", fetch });

describe("the push key", () => {
  it("is read from /push/key", async () => {
    const fetch = answers(200, { key: "BKey" });
    expect(await fetchPushKey(at(fetch))).toEqual({ ok: true, key: "BKey" });
    expect(fetch).toHaveBeenCalledWith("https://live.example/push/key", expect.anything());
  });
  it("says when push is off, and when the answer isn't a key", async () => {
    expect(await fetchPushKey(at(answers(503, { error: "push-off" })))).toEqual({ ok: false, error: "push-off", status: 503 });
    expect(await fetchPushKey(at(answers(200, {})))).toEqual({ ok: false, error: "unexpected", status: 200 });
  });
});

describe("setting a reminder", () => {
  it("posts the contract's body; 201 is new, 200 the same one again", async () => {
    const fetch = answers(201, receipt);
    expect(await putReminder(request, at(fetch))).toEqual({ ok: true, created: true, reminder: receipt });
    const [url, init] = fetch.mock.calls[0]!;
    expect(url).toBe("https://live.example/reminders");
    expect(init).toMatchObject({ method: "POST", headers: { "content-type": "application/json" } });
    expect(JSON.parse(init!.body as string)).toEqual(request);
    expect(await putReminder(request, at(answers(200, { ...receipt, basis: "live" })))).toEqual({ ok: true, created: false, reminder: { ...receipt, basis: "live" } });
  });

  it.each([
    [400, "bad-request"], [403, "origin"], [409, "too-many"],
    [422, "operator"], [422, "unknown-trip"], [422, "mismatch"], [422, "lead"], [422, "past"], [422, "too-far"], [422, "endpoint-host"], [422, "cancelled"],
    [413, "too-large"], [415, "content-type"], [429, "too-many-requests"], [503, "push-off"], [503, "full"],
  ])("%i %s", async (status, error) => {
    expect(await putReminder(request, at(answers(status, { error })))).toEqual({ ok: false, error, status });
  });

  it.each([[413, "too-large"], [415, "content-type"], [429, "too-many-requests"]])("%i without a code is %s", async (status, error) => {
    expect(await putReminder(request, at(answers(status, "")))).toEqual({ ok: false, error, status });
  });

  it("carries a replay's label, and only when it is true", async () => {
    expect(await putReminder(request, at(answers(201, { ...receipt, illustrative: true })))).toEqual({ ok: true, created: true, reminder: { ...receipt, illustrative: true } });
    const real = await putReminder(request, at(answers(201, { ...receipt, illustrative: "yes" })));
    expect(real.ok && "illustrative" in real.reminder).toBe(false);
  });

  it("passes on Retry-After", async () => {
    expect(await putReminder(request, at(answers(429, { error: "slow" }, { "retry-after": "30" })))).toEqual({ ok: false, error: "too-many-requests", status: 429, retryAfterSeconds: 30 });
  });

  it("anything else is unexpected, and no answer is unreachable", async () => {
    expect(await putReminder(request, at(answers(502, "<html>")))).toEqual({ ok: false, error: "unexpected", status: 502 });
    expect(await putReminder(request, at(answers(422, { error: "new-code" })))).toEqual({ ok: false, error: "unexpected", status: 422 });
    expect(await putReminder(request, at(answers(201, { id: "x" })))).toEqual({ ok: false, error: "unexpected", status: 201 });
    expect(await putReminder(request, at(vi.fn(async () => Promise.reject(new TypeError("offline")))))).toEqual({ ok: false, error: "unreachable", status: 0 });
  });

  it("gives up on a service that never answers", async () => {
    const hangs = vi.fn<typeof fetch>((_, init) => new Promise((_ok, no) => init!.signal!.addEventListener("abort", () => no(init!.signal!.reason))));
    expect(await putReminder(request, { ...at(hangs), timeoutMs: 5 })).toEqual({ ok: false, error: "unreachable", status: 0 });
    // Nor on one that answers and never finishes its body.
    const stalls = vi.fn<typeof fetch>(async (_, init) => new Response(new ReadableStream({ start: (c) => init!.signal!.addEventListener("abort", () => c.error(init!.signal!.reason)) })));
    expect(await putReminder(request, { ...at(stalls), timeoutMs: 5 })).toEqual({ ok: false, error: "unreachable", status: 0 });
  });

  it("keeps a refusal's status and Retry-After when its body never ends", async () => {
    const stalls = vi.fn<typeof fetch>(async (_, init) => new Response(new ReadableStream({ start: (c) => init!.signal!.addEventListener("abort", () => c.error(init!.signal!.reason)) }), { status: 429, headers: { "retry-after": "60" } }));
    expect(await putReminder(request, { ...at(stalls), timeoutMs: 5 })).toEqual({ ok: false, error: "too-many-requests", status: 429, retryAfterSeconds: 60 });
  });
});

describe("deleting a reminder", () => {
  it("is done at 204", async () => {
    const fetch = answers(204);
    expect(await deleteReminder("a/b", at(fetch))).toEqual({ ok: true });
    expect(fetch).toHaveBeenCalledWith("https://live.example/reminders/a%2Fb", expect.objectContaining({ method: "DELETE" }));
  });
  it("says when the page's origin isn't allowed", async () => {
    expect(await deleteReminder("a", at(answers(403, { error: "origin" })))).toEqual({ ok: false, error: "origin", status: 403 });
  });
  it("says when it was too often", async () => {
    expect(await deleteReminder("a", at(answers(429)))).toEqual({ ok: false, error: "too-many-requests", status: 429 });
  });
});
