import assert from "node:assert/strict";
import { test } from "node:test";
import { DedupeTracker, parseSseFrames } from "../src/a2s.js";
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

test("asForeignQuake accepts only foreign quakes with identity fields", () => {
  assert.ok(asForeignQuake(makeQuake()));
  assert.equal(asForeignQuake(makeQuake({ foreign: false })), null);
  assert.equal(asForeignQuake({ kind: "eew", key: "x", updatedAt: "y", foreign: true }), null);
  assert.equal(asForeignQuake(null), null);
  assert.equal(asForeignQuake("quake"), null);
});
