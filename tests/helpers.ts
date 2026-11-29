// ==========================================
// 🧪 Shared test fixtures
// ==========================================
// 📌 Factory for foreign quake events in tests.
import type { QuakeEvent } from "../src/types.js";

let counter = 0;

export function makeQuake(overrides: Partial<QuakeEvent> = {}): QuakeEvent {
  counter++;
  return {
    kind: "quake",
    key: `usgs:test-${counter}`,
    updatedAt: "2026-11-29T00:00:00.000Z",
    telegramId: `test-${counter}`,
    time: "2026/11/29 09:00:00",
    announcedTime: "2026/11/29 09:05:00",
    originTime: "2026/11/29 09:00:00",
    hypocenter: "Test Hypocenter",
    magnitude: 6.0,
    depthKm: 40,
    maxScale: -1,
    tsunamiKind: "None",
    tsunamiText: null,
    foreign: true,
    lat: 23.5,
    lon: 120.8,
    sources: ["usgs"],
    ...overrides,
  };
}

// 🕐 "YYYY/MM/DD HH:mm:ss" (JST) for a given epoch ms, for building
// events at controlled ages relative to a fixed "now".
export function jstStamp(epochMs: number): string {
  const jst = new Date(epochMs + 9 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${jst.getUTCFullYear()}/${pad(jst.getUTCMonth() + 1)}/${pad(jst.getUTCDate())} ${pad(jst.getUTCHours())}:${pad(jst.getUTCMinutes())}:${pad(jst.getUTCSeconds())}`;
}
