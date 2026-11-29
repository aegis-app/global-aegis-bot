// ==========================================
// 📌 A.A.S event contract (subset)
// ==========================================
// 📌 Only the fields Global Aegis consumes are declared here. The full
// contract lives in aegis-alert-system (A2sEvent); this bot reads quake
// events only, and only those flagged as foreign.

// ------------------------------------------
// 🌍 Foreign quake event (kind: "quake", foreign: true)
// ------------------------------------------
export interface QuakeEvent {
  kind: "quake";
  // 🔑 Event identity. Updates to the same event keep the key and
  // advance updatedAt; dedupe is by the pair (key, updatedAt).
  key: string;
  updatedAt: string;
  telegramId: string;
  // 🕐 Representative time as written by A.A.S ("YYYY/MM/DD HH:mm:ss",
  // JST). For foreign events this can be the announcement time, so the
  // origin time below takes precedence whenever it exists.
  time: string;
  announcedTime: string;
  // 🕐 Origin time in the source notation. Present for foreign events;
  // null for domestic ones (which this bot ignores anyway).
  originTime: string | null;
  hypocenter: string;
  magnitude: number | null;
  depthKm: number | null;
  // 📳 Maximum JMA seismic intensity code. Always -1 (unknown) abroad.
  maxScale: number;
  tsunamiKind: string;
  tsunamiText: string | null;
  foreign: boolean;
  lat: number | null;
  lon: number | null;
  // 📡 Source ids that contributed to this event
  // ("usgs" | "emsc" | "bmkg" | "cwa" | "p2p" | ...).
  sources: string[];
}

// 📦 Any event envelope, as delivered by /v1/events and /v1/stream.
// Non-quake kinds are only inspected for kind/foreign and then dropped.
export interface A2sEventEnvelope {
  kind: string;
  key: string;
  updatedAt: string;
  foreign?: boolean;
}

// 🔍 Narrow an unknown payload to a foreign quake event.
export function asForeignQuake(value: unknown): QuakeEvent | null {
  if (typeof value !== "object" || value === null) return null;
  const e = value as Record<string, unknown>;
  if (e.kind !== "quake" || e.foreign !== true) return null;
  if (typeof e.key !== "string" || typeof e.updatedAt !== "string") return null;
  return value as unknown as QuakeEvent;
}

// 🕐 Parse an A.A.S time string into epoch milliseconds.
// Accepts ISO 8601 (with offset / Z) and the A.A.S notation
// "YYYY/MM/DD HH:mm:ss", which is JST (UTC+9). Returns null when the
// text cannot be interpreted.
export function parseA2sTime(text: string | null | undefined): number | null {
  if (!text) return null;
  const trimmed = text.trim();
  const m = /^(\d{4})\/(\d{2})\/(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(trimmed);
  if (m) {
    const [, y, mo, d, h, mi, s] = m;
    // JST has no daylight saving; UTC = JST - 9h.
    return Date.UTC(+y, +mo - 1, +d, +h - 9, +mi, +s);
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : parsed;
}

// 🕐 Origin time of a quake event in epoch milliseconds (originTime
// first, falling back to time). Null when unparseable.
export function quakeOriginMs(e: Pick<QuakeEvent, "time" | "originTime">): number | null {
  return parseA2sTime(e.originTime ?? e.time) ?? parseA2sTime(e.time);
}
