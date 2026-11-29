// ==========================================
// 🧪 Stale-event guard + journal tests
// ==========================================
import assert from "node:assert/strict";
import { test } from "node:test";
import { QuakeGuard, QuakeJournal, STALE_MS } from "../src/guard.js";
import { jstStamp, makeQuake } from "./helpers.js";

// Fixed "now": 2026-11-29T12:00:00Z.
const NOW = Date.UTC(2026, 10, 29, 12, 0, 0);

function agedQuake(ageMs: number, overrides: Parameters<typeof makeQuake>[0] = {}) {
  const origin = jstStamp(NOW - ageMs);
  return makeQuake({ originTime: origin, time: origin, ...overrides });
}

test("a fresh event notifies on first sight", () => {
  const guard = new QuakeGuard();
  assert.equal(guard.apply(agedQuake(5 * 60 * 1000), NOW), "notify");
});

test("an event first seen exactly 60 minutes after origin is baselined, not notified", () => {
  const guard = new QuakeGuard();
  assert.equal(guard.apply(agedQuake(STALE_MS), NOW), "skip");
});

test("a stale first-seen event does not notify on a same-magnitude update", () => {
  const guard = new QuakeGuard();
  const first = agedQuake(3 * 60 * 60 * 1000, { magnitude: 6.0 });
  assert.equal(guard.apply(first, NOW), "skip");
  const update = { ...first, updatedAt: "2026-11-29T12:30:00.000Z", magnitude: 6.0 };
  assert.equal(guard.apply(update, NOW + 30 * 60 * 1000), "skip");
});

test("a stale event notifies when its magnitude later increases", () => {
  const guard = new QuakeGuard();
  const first = agedQuake(3 * 60 * 60 * 1000, { magnitude: 6.0 });
  assert.equal(guard.apply(first, NOW), "skip");
  const update = { ...first, updatedAt: "2026-11-29T12:30:00.000Z", magnitude: 6.4 };
  assert.equal(guard.apply(update, NOW + 30 * 60 * 1000), "notify");
  // And a decrease after the increase does not notify again.
  const down = { ...update, updatedAt: "2026-11-29T13:00:00.000Z", magnitude: 6.1 };
  assert.equal(guard.apply(down, NOW + 60 * 60 * 1000), "skip");
});

test("a fresh event's update notifies even when the magnitude is unchanged (B-1)", () => {
  const guard = new QuakeGuard();
  const first = agedQuake(60 * 1000, { magnitude: 5.5 });
  assert.equal(guard.apply(first, NOW), "notify");
  // Same magnitude, still fresh (11 minutes old): the update may
  // carry a revised hypocentre or depth, so it notifies.
  const same = { ...first, updatedAt: "2026-11-29T12:10:00.000Z", magnitude: 5.5 };
  assert.equal(guard.apply(same, NOW + 10 * 60 * 1000), "notify");
  const bigger = { ...first, updatedAt: "2026-11-29T12:20:00.000Z", magnitude: 5.9 };
  assert.equal(guard.apply(bigger, NOW + 20 * 60 * 1000), "notify");
});

test("a fresh event's update notifies even when the magnitude decreases (B-1)", () => {
  const guard = new QuakeGuard();
  const first = agedQuake(5 * 60 * 1000, { magnitude: 6.0 });
  assert.equal(guard.apply(first, NOW), "notify");
  const smaller = { ...first, updatedAt: "2026-11-29T12:10:00.000Z", magnitude: 5.7 };
  assert.equal(guard.apply(smaller, NOW + 10 * 60 * 1000), "notify");
});

test("once the event turns stale, updates notify only on a magnitude increase (B-1)", () => {
  const guard = new QuakeGuard();
  const first = agedQuake(5 * 60 * 1000, { magnitude: 5.5 });
  assert.equal(guard.apply(first, NOW), "notify");
  // 2 hours later the same event is stale: same magnitude → skip.
  const same = { ...first, updatedAt: "2026-11-29T14:00:00.000Z", magnitude: 5.5 };
  assert.equal(guard.apply(same, NOW + 2 * 60 * 60 * 1000), "skip");
  // A magnitude increase past the baseline max still notifies.
  const bigger = { ...first, updatedAt: "2026-11-29T14:10:00.000Z", magnitude: 5.8 };
  assert.equal(guard.apply(bigger, NOW + 2 * 60 * 60 * 1000 + 10 * 60 * 1000), "notify");
});

test("unparseable origin time disables the stale guard", () => {
  const guard = new QuakeGuard();
  const e = makeQuake({ originTime: "not-a-time", time: "also-not-a-time" });
  assert.equal(guard.apply(e, NOW), "notify");
});

test("recordBaseline sets the magnitude watermark used by the stale rule", () => {
  const guard = new QuakeGuard();
  const first = agedQuake(10 * 60 * 1000, { magnitude: 6.0 });
  guard.recordBaseline(first);
  // While the event is still fresh, an update notifies (B-1) and
  // raises the watermark to 6.2.
  const bigger = { ...first, updatedAt: "2026-11-29T12:06:00.000Z", magnitude: 6.2 };
  assert.equal(guard.apply(bigger, NOW), "notify");
  // Two hours later the event is stale: the watermark decides.
  const same = { ...first, updatedAt: "2026-11-29T14:00:00.000Z", magnitude: 6.2 };
  assert.equal(guard.apply(same, NOW + 2 * 60 * 60 * 1000), "skip");
  const above = { ...first, updatedAt: "2026-11-29T14:05:00.000Z", magnitude: 6.5 };
  assert.equal(guard.apply(above, NOW + 2 * 60 * 60 * 1000), "notify");
});

test("journal returns newest first and caps its size", () => {
  const journal = new QuakeJournal(3);
  const older = agedQuake(50 * 60 * 1000, { key: "k:old" });
  const newer = agedQuake(10 * 60 * 1000, { key: "k:new" });
  const mid = agedQuake(30 * 60 * 1000, { key: "k:mid" });
  const newest = agedQuake(60 * 1000, { key: "k:newest" });
  journal.record(older);
  journal.record(newer);
  journal.record(mid);
  assert.deepEqual(journal.latest(10).map((e) => e.key), ["k:new", "k:mid", "k:old"]);
  journal.record(newest);
  assert.equal(journal.size, 3);
  assert.deepEqual(journal.latest(2).map((e) => e.key), ["k:newest", "k:new"]);
});
