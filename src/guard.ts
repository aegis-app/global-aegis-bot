// ==========================================
// 🛡️ Stale-event guard + recent-event journal
// ==========================================
// 📌 Lesson carried over from A.E.G.I.S: when a source re-delivers
// an old telegram, A.A.S may store it with a fresh updatedAt, and a
// naive bot would re-post a hours-old earthquake as breaking news.
// Foreign events have no JMA intensity, so the guard keys on
// magnitude instead: an event first seen ≥60 minutes after its
// origin is baselined silently, and a known event re-notifies only
// when its magnitude grows past the maximum seen so far.

import { quakeOriginMs, type QuakeEvent } from "./types.js";

// 🕐 Age at first sight from which an event counts as stale.
// Exactly 60 minutes counts as stale.
export const STALE_MS = 60 * 60 * 1000;

export type GuardDecision = "notify" | "skip";

interface GuardEntry {
  maxMagnitude: number | null;
}

export class QuakeGuard {
  private entries = new Map<string, GuardEntry>();

  constructor(private readonly maxEntries = 5000) {}

  // 📥 Record an event as known WITHOUT notifying (startup seeding
  // and stale baselining share this path).
  recordBaseline(event: QuakeEvent): void {
    const prev = this.entries.get(event.key);
    const maxMagnitude =
      event.magnitude !== null && (prev?.maxMagnitude == null || event.magnitude > prev.maxMagnitude)
        ? event.magnitude
        : (prev?.maxMagnitude ?? event.magnitude);
    this.entries.set(event.key, { maxMagnitude });
    this.trim();
  }

  // 🔍 Decide whether this delivery should produce an alert.
  apply(event: QuakeEvent, nowMs: number = Date.now()): GuardDecision {
    const prev = this.entries.get(event.key);
    if (prev === undefined) {
      this.recordBaseline(event);
      const originMs = quakeOriginMs(event);
      // 🕐 Unparseable origin time → the guard does not apply.
      if (originMs !== null && nowMs - originMs >= STALE_MS) return "skip";
      return "notify";
    }
    // 🔄 Known event: notify only on a magnitude increase.
    if (event.magnitude !== null && (prev.maxMagnitude === null || event.magnitude > prev.maxMagnitude)) {
      this.recordBaseline(event);
      return "notify";
    }
    return "skip";
  }

  private trim(): void {
    if (this.entries.size <= this.maxEntries) return;
    const excess = this.entries.size - this.maxEntries;
    let removed = 0;
    for (const key of this.entries.keys()) {
      if (removed >= excess) break;
      this.entries.delete(key);
      removed++;
    }
  }

  get size(): number {
    return this.entries.size;
  }
}

// ------------------------------------------
// 📰 Journal of recent foreign quakes (for /latest)
// ------------------------------------------
// 📌 In-memory, newest-first by origin time. Events are kept even
// when their magnitude is unknown — /latest renders those as "M?".
export class QuakeJournal {
  private events = new Map<string, QuakeEvent>();

  constructor(private readonly maxEntries = 50) {}

  record(event: QuakeEvent): void {
    this.events.set(event.key, event);
    if (this.events.size > this.maxEntries) {
      const sorted = this.sorted();
      for (const e of sorted.slice(this.maxEntries)) this.events.delete(e.key);
    }
  }

  private sorted(): QuakeEvent[] {
    return [...this.events.values()].sort((a, b) => {
      const ta = quakeOriginMs(a) ?? 0;
      const tb = quakeOriginMs(b) ?? 0;
      return tb - ta;
    });
  }

  latest(limit = 10): QuakeEvent[] {
    return this.sorted().slice(0, limit);
  }

  get size(): number {
    return this.events.size;
  }
}
