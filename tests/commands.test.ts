import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCommandsJson } from "../src/commands.js";

// 📌 Startup registration (src/index.ts via src/deploy.ts) PUTs
// exactly this JSON; pin the count and names so a dropped or
// renamed command is caught before deploy.
test("command JSON yields the 7 global commands", () => {
  const json = buildCommandsJson() as { name: string }[];
  assert.equal(json.length, 7);
  assert.deepEqual(
    json.map((c) => c.name),
    ["subscribe", "unsubscribe", "subscriptions", "latest", "status", "test", "help"],
  );
});
