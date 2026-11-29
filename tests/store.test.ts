// ==========================================
// 🧪 Subscription store tests
// ==========================================
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { matchesSubscription, SubscriptionStore, type Subscription } from "../src/store.js";
import { makeQuake } from "./helpers.js";

function tempStorePath(): string {
  const dir = mkdtempSync(join(tmpdir(), "global-aegis-store-"));
  return join(dir, "subscriptions.json");
}

test("store round-trip: upsert, save, reload", () => {
  const path = tempStorePath();
  const store = new SubscriptionStore(path);
  store.load();
  store.upsert({ guildId: "g1", channelId: "c1", minMagnitude: 5.5, region: "taiwan" });
  store.upsert({ guildId: "g1", channelId: "c2" });
  assert.equal(store.count, 2);

  const reloaded = new SubscriptionStore(path);
  reloaded.load();
  assert.equal(reloaded.count, 2);
  const c1 = reloaded.get("c1");
  assert.equal(c1?.minMagnitude, 5.5);
  assert.equal(c1?.region, "taiwan");
  const c2 = reloaded.get("c2");
  assert.equal(c2?.minMagnitude, 5.0); // default
  assert.equal(c2?.region, "all"); // default
  assert.deepEqual(reloaded.forGuild("g1").map((s) => s.channelId), ["c1", "c2"]);
});

test("upsert on an existing channel updates thresholds but keeps createdAt", () => {
  const path = tempStorePath();
  const store = new SubscriptionStore(path);
  const first = store.upsert({ guildId: "g1", channelId: "c1", minMagnitude: 5.0 });
  const second = store.upsert({ guildId: "g1", channelId: "c1", minMagnitude: 6.5 });
  assert.equal(second.createdAt, first.createdAt);
  assert.equal(second.minMagnitude, 6.5);
  assert.equal(store.count, 1);
});

test("remove deletes and persists", () => {
  const path = tempStorePath();
  const store = new SubscriptionStore(path);
  store.upsert({ guildId: "g1", channelId: "c1" });
  assert.equal(store.remove("c1"), true);
  assert.equal(store.remove("c1"), false);
  const reloaded = new SubscriptionStore(path);
  reloaded.load();
  assert.equal(reloaded.count, 0);
});

test("corrupt file is moved aside and recovered empty", () => {
  const path = tempStorePath();
  writeFileSync(path, "{ this is not json", "utf8");
  const store = new SubscriptionStore(path);
  store.load();
  assert.equal(store.count, 0);
  const files = readdirSync(join(path, ".."));
  assert.ok(files.some((f) => f.includes(".corrupt-")), "corrupt file preserved aside");
  assert.ok(!existsSync(path), "original path cleared for the next save");
  // The store stays usable afterwards.
  store.upsert({ guildId: "g1", channelId: "c1" });
  assert.ok(existsSync(path));
});

test("a record with an unknown region id is dropped on load", () => {
  const path = tempStorePath();
  writeFileSync(
    path,
    JSON.stringify({
      subscriptions: [
        { guildId: "g1", channelId: "c-ok", minMagnitude: 5.0, region: "taiwan" },
        { guildId: "g1", channelId: "c-bad", minMagnitude: 5.0, region: "atlantis" },
        { guildId: "g1", channelId: "c-all", minMagnitude: 5.0, region: "all" },
      ],
    }),
    "utf8",
  );
  const store = new SubscriptionStore(path);
  store.load();
  assert.equal(store.count, 2);
  assert.ok(store.get("c-ok"));
  assert.equal(store.get("c-bad"), undefined);
  assert.ok(store.get("c-all"));
});

test("saved JSON ends with a trailing newline", () => {
  const path = tempStorePath();
  const store = new SubscriptionStore(path);
  store.upsert({ guildId: "g1", channelId: "c1" });
  const raw = readFileSync(path, "utf8");
  assert.ok(raw.endsWith("}\n"), "file ends with a newline");
  assert.ok(!raw.endsWith("\n\n"), "exactly one trailing newline");
});

test("missing createdAt/updatedAt default to load time, not the epoch", () => {
  const path = tempStorePath();
  writeFileSync(
    path,
    JSON.stringify({ subscriptions: [{ guildId: "g1", channelId: "c1", minMagnitude: 5.0, region: "all" }] }),
    "utf8",
  );
  const before = Date.now();
  const store = new SubscriptionStore(path);
  store.load();
  const after = Date.now();
  const sub = store.get("c1");
  assert.ok(sub);
  for (const stamp of [sub.createdAt, sub.updatedAt]) {
    const ms = Date.parse(stamp);
    assert.ok(ms >= before - 1000 && ms <= after + 1000, `${stamp} is near load time`);
  }
});

function sub(partial: Partial<Subscription>): Subscription {
  return {
    guildId: "g1",
    channelId: "c1",
    minMagnitude: 5.0,
    region: "all",
    createdAt: "2026-11-29T00:00:00.000Z",
    updatedAt: "2026-11-29T00:00:00.000Z",
    ...partial,
  };
}

test("filter: magnitude threshold", () => {
  const taiwanQuake = makeQuake({ magnitude: 5.4, lat: 23.5, lon: 120.8 });
  assert.equal(matchesSubscription(sub({ minMagnitude: 5.0 }), taiwanQuake), true);
  assert.equal(matchesSubscription(sub({ minMagnitude: 5.4 }), taiwanQuake), true);
  assert.equal(matchesSubscription(sub({ minMagnitude: 5.5 }), taiwanQuake), false);
});

test("filter: region matching", () => {
  const taiwanQuake = makeQuake({ magnitude: 6.0, lat: 23.5, lon: 120.8 });
  assert.equal(matchesSubscription(sub({ region: "all" }), taiwanQuake), true);
  assert.equal(matchesSubscription(sub({ region: "taiwan" }), taiwanQuake), true);
  assert.equal(matchesSubscription(sub({ region: "indonesia" }), taiwanQuake), false);
});

test("filter: unknown magnitude never notifies", () => {
  const unknown = makeQuake({ magnitude: null });
  assert.equal(matchesSubscription(sub({ minMagnitude: 0 }), unknown), false);
});

test("store.matching applies the same matrix", () => {
  const path = tempStorePath();
  const store = new SubscriptionStore(path);
  store.upsert({ guildId: "g1", channelId: "c-all", minMagnitude: 5.0, region: "all" });
  store.upsert({ guildId: "g1", channelId: "c-tw", minMagnitude: 6.0, region: "taiwan" });
  store.upsert({ guildId: "g2", channelId: "c-big", minMagnitude: 7.0, region: "all" });
  const quake = makeQuake({ magnitude: 6.2, lat: 23.5, lon: 120.8 });
  assert.deepEqual(store.matching(quake).map((s) => s.channelId), ["c-all", "c-tw"]);
});
