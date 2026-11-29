// ==========================================
// 🧪 A.A.S intake tests
// ==========================================
import assert from "node:assert/strict";
import { test } from "node:test";
import { A2sClient, DedupeTracker, LogThrottle, parseSseFrames, sortByUpdatedAt } from "../src/a2s.js";
import { asForeignQuake, parseA2sTime } from "../src/types.js";
import { makeQuake } from "./helpers.js";

test("parseSseFrames extracts event/data frames and skips heartbeats", () => {
  const raw = ": ping 123\n\nevent: quake\ndata: {\"key\":\"a\"}\n\nevent: ready\ndata: {}\n\n";
  const { frames, rest } = parseSseFrames(raw);
  assert.equal(rest, "");
  assert.deepEqual(frames, [
    { event: "quake", data: "{\"key\":\"a\"}" },
    { event: "ready", data: "{}" },
  ]);
});

test("parseSseFrames keeps an incomplete tail in rest", () => {
  const { frames, rest } = parseSseFrames("event: quake\ndata: {\"key\":\"a\"}\n\nevent: quake\ndata: {\"ke");
  assert.equal(frames.length, 1);
  assert.equal(rest, "event: quake\ndata: {\"ke");
});

test("dedupe: same (key, updatedAt) is not new; advanced updatedAt is", () => {
  const tracker = new DedupeTracker();
  const e = makeQuake();
  assert.equal(tracker.isNew(e), true);
  tracker.mark(e);
  assert.equal(tracker.isNew(e), false);
  const updated = { ...e, updatedAt: "2026-11-29T01:00:00.000Z" };
  assert.equal(tracker.isNew(updated), true);
  tracker.mark(updated);
  assert.equal(tracker.isNew(e), false); // older updatedAt stays seen
});

test("parseA2sTime: JST notation and ISO", () => {
  assert.equal(parseA2sTime("2026/11/29 09:00:00"), Date.UTC(2026, 10, 29, 0, 0, 0));
  assert.equal(parseA2sTime("2026-11-29T09:00:00.000Z"), Date.UTC(2026, 10, 29, 9, 0, 0));
  assert.equal(parseA2sTime("garbage"), null);
  assert.equal(parseA2sTime(null), null);
});

test("sortByUpdatedAt orders ascending without mutating the input (B-3)", () => {
  const late = makeQuake({ key: "k:late", updatedAt: "2026-11-29T02:00:00.000Z" });
  const early = makeQuake({ key: "k:early", updatedAt: "2026-11-29T01:00:00.000Z" });
  const mid = makeQuake({ key: "k:mid", updatedAt: "2026-11-29T01:30:00.000Z" });
  const input = [late, early, mid];
  const sorted = sortByUpdatedAt(input) as typeof input;
  assert.deepEqual(sorted.map((e) => e.key), ["k:early", "k:mid", "k:late"]);
  assert.deepEqual(input.map((e) => e.key), ["k:late", "k:early", "k:mid"]);
});

test("LogThrottle logs the first occurrence and then every 100th", () => {
  const throttle = new LogThrottle(100);
  assert.equal(throttle.next(), true); // 1st
  for (let i = 0; i < 98; i++) assert.equal(throttle.next(), false); // 2nd..99th
  assert.equal(throttle.next(), true); // 100th
  assert.equal(throttle.total, 100);
  for (let i = 0; i < 99; i++) assert.equal(throttle.next(), false); // 101st..199th
  assert.equal(throttle.next(), true); // 200th
});

// ------------------------------------------
// 🌐 A2sClient against a fake fetch
// ------------------------------------------
function streamResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) controller.enqueue(encoder.encode(c));
      controller.close();
    },
  });
  return new Response(stream, { status: 200, headers: { "Content-Type": "text/event-stream" } });
}

function eventFrame(event: unknown): string {
  return `event: event\ndata: ${JSON.stringify(event)}\n\n`;
}

const READY_FRAME = "event: ready\ndata: {}\n\n";

function keysOf(events: unknown[]): string[] {
  return events.map((e) => (e as { key: string }).key);
}

test("first-connection frames before ready go to onReplay, later frames to onEvent (B-2)", async () => {
  const replayed: unknown[] = [];
  const delivered: unknown[] = [];
  const evReplay = makeQuake({ key: "usgs:replay-a" });
  const evLive = makeQuake({ key: "usgs:live-b" });
  const fetchFn = async (url: string) => {
    if (url.includes("/v1/stream")) {
      return streamResponse([eventFrame(evReplay), READY_FRAME, eventFrame(evLive)]);
    }
    return Response.json({ events: [] });
  };
  const client = new A2sClient({
    baseUrl: "http://a2s.test",
    token: "t",
    fetchFn: fetchFn as unknown as typeof fetch,
    onReplay: (e) => replayed.push(e),
    onEvent: (e) => {
      delivered.push(e);
      client.stop();
    },
  });
  await client.seedFromRest(() => {});
  await client.run();
  assert.deepEqual(keysOf(replayed), ["usgs:replay-a"]);
  assert.deepEqual(keysOf(delivered), ["usgs:live-b"]);
});

test("replay treatment applies to the first connection only (B-2)", async () => {
  const replayed: unknown[] = [];
  const delivered: unknown[] = [];
  const evA = makeQuake({ key: "usgs:first-a" });
  const evB = makeQuake({ key: "usgs:first-b" });
  const evC = makeQuake({ key: "usgs:second-c" });
  const evD = makeQuake({ key: "usgs:second-d" });
  let streamCalls = 0;
  const fetchFn = async (url: string) => {
    if (url.includes("/v1/stream")) {
      streamCalls++;
      return streamCalls === 1
        ? streamResponse([eventFrame(evA), READY_FRAME, eventFrame(evB)])
        : streamResponse([eventFrame(evC), READY_FRAME, eventFrame(evD)]);
    }
    return Response.json({ events: [] });
  };
  const client = new A2sClient({
    baseUrl: "http://a2s.test",
    token: "t",
    fetchFn: fetchFn as unknown as typeof fetch,
    onReplay: (e) => replayed.push(e),
    onEvent: (e) => {
      delivered.push(e);
      if ((e as { key: string }).key === "usgs:second-d") client.stop();
    },
  });
  await client.seedFromRest(() => {});
  await client.run();
  // Only the first connection's pre-ready frame is replay; the
  // second connection's pre-ready frame is delivered live.
  assert.deepEqual(keysOf(replayed), ["usgs:first-a"]);
  assert.deepEqual(keysOf(delivered), ["usgs:first-b", "usgs:second-c", "usgs:second-d"]);
});

test("REST recovery delivers missed events in updatedAt ascending order (B-3)", async () => {
  const delivered: unknown[] = [];
  const seedEvent = makeQuake({ key: "usgs:seed", updatedAt: "2026-11-29T00:00:00.000Z" });
  const late = makeQuake({ key: "usgs:late", updatedAt: "2026-11-29T02:00:00.000Z" });
  const early = makeQuake({ key: "usgs:early", updatedAt: "2026-11-29T01:00:00.000Z" });
  const fetchFn = async (url: string) => {
    if (url.includes("/v1/stream")) return streamResponse([]);
    if (url.includes("since=")) return Response.json({ events: [late, early] }); // out of order on the wire
    return Response.json({ events: [seedEvent] });
  };
  const client = new A2sClient({
    baseUrl: "http://a2s.test",
    token: "t",
    fetchFn: fetchFn as unknown as typeof fetch,
    onEvent: (e) => {
      delivered.push(e);
      if (delivered.length === 2) client.stop();
    },
  });
  await client.seedFromRest(() => {});
  await client.run();
  assert.deepEqual(keysOf(delivered), ["usgs:early", "usgs:late"]);
});

test("asForeignQuake accepts only foreign quakes with identity fields", () => {
  assert.ok(asForeignQuake(makeQuake()));
  assert.equal(asForeignQuake(makeQuake({ foreign: false })), null);
  assert.equal(asForeignQuake({ kind: "eew", key: "x", updatedAt: "y", foreign: true }), null);
  assert.equal(asForeignQuake(null), null);
  assert.equal(asForeignQuake("quake"), null);
});
