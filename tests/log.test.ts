// ==========================================
// 🧪 Central logger tests
// ==========================================
import assert from "node:assert/strict";
import { test } from "node:test";
import { formatLogLine } from "../src/log.js";

test("log lines are '[<ISO time>] [<component>] <message>'", () => {
  const now = new Date("2026-11-29T03:04:05.678Z");
  assert.equal(formatLogLine("a2s", "connected", now), "[2026-11-29T03:04:05.678Z] [a2s] connected");
  assert.equal(formatLogLine("main", "loaded 3 subscription(s)", now), "[2026-11-29T03:04:05.678Z] [main] loaded 3 subscription(s)");
});
