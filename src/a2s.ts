// ==========================================
// 📡 A.A.S intake (SSE live + REST recovery)
// ==========================================
// 📌 Same protocol the A.E.G.I.S bot uses: subscribe to
// GET /v1/stream (SSE), and whenever the stream (re)connects,
// recover missed events with GET /v1/events?since=<last updatedAt>.
// Authentication is a Bearer token from the environment; it is
// never logged and never hardcoded.

import { logError } from "./log.js";
import type { A2sEventEnvelope } from "./types.js";

// ------------------------------------------
// 📡 SSE frame parsing (pure, tested)
// ------------------------------------------
export interface SseFrame {
  event: string;
  data: string;
}

// 📌 Extract complete frames from a text buffer. The remainder is
// returned so the caller can prepend it to the next chunk. Comment
// lines (": ping ...") are heartbeats and are skipped; A.A.S ends
// the initial replay with an `event: ready` frame.
export function parseSseFrames(buffer: string): { frames: SseFrame[]; rest: string } {
  const frames: SseFrame[] = [];
  const normalized = buffer.replace(/\r\n/g, "\n");
  const parts = normalized.split("\n\n");
  const rest = parts.pop() ?? "";
  for (const part of parts) {
    if (!part.trim()) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith(":")) continue;
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0 || event !== "message") {
      frames.push({ event, data: dataLines.join("\n") });
    }
  }
  return { frames, rest };
}

// ------------------------------------------
// 🔁 Dedupe by (key, updatedAt) (pure, tested)
// ------------------------------------------
// 📌 SSE reconnects replay retained events and REST recovery can
// deliver the same event again. An event is new only when its key
// was never seen or its updatedAt advanced past the recorded one.
export class DedupeTracker {
  private seen = new Map<string, string>();

  constructor(private readonly maxEntries = 5000) {}

  isNew(event: A2sEventEnvelope): boolean {
    const prev = this.seen.get(event.key);
    return prev === undefined || event.updatedAt > prev;
  }

  mark(event: A2sEventEnvelope): void {
    this.seen.set(event.key, event.updatedAt);
    if (this.seen.size > this.maxEntries) {
      const excess = this.seen.size - this.maxEntries;
      let removed = 0;
      for (const key of this.seen.keys()) {
        if (removed >= excess) break;
        this.seen.delete(key);
        removed++;
      }
    }
  }

  seed(events: Iterable<A2sEventEnvelope>): void {
    for (const e of events) this.mark(e);
  }

  get size(): number {
    return this.seen.size;
  }
}

// ------------------------------------------
// 🕐 updatedAt ordering (pure, tested)
// ------------------------------------------
// 📌 REST recovery must process events oldest-update first so
// the guard sees revisions in order and alerts post in the
// order the hub recorded them (Aegis Bot common spec, B-3).
export function sortByUpdatedAt(events: unknown[]): unknown[] {
  const stamp = (e: unknown): string =>
    typeof e === "object" && e !== null && typeof (e as { updatedAt?: unknown }).updatedAt === "string"
      ? ((e as { updatedAt: string }).updatedAt as string)
      : "";
  return [...events].sort((a, b) => {
    const ta = stamp(a);
    const tb = stamp(b);
    return ta < tb ? -1 : ta > tb ? 1 : 0;
  });
}

// ------------------------------------------
// 🔇 Log throttle (pure, tested)
// ------------------------------------------
// 📌 For recurring low-value log lines (e.g. broken SSE frames):
// log the first occurrence and then every Nth, so the problem
// stays visible without flooding the log.
export class LogThrottle {
  private count = 0;

  constructor(private readonly every = 100) {}

  // 📥 Record one occurrence; true when this one should be logged.
  next(): boolean {
    this.count++;
    return this.count === 1 || this.count % this.every === 0;
  }

  get total(): number {
    return this.count;
  }
}

// ------------------------------------------
// 🌐 A2S client
// ------------------------------------------
export interface A2sClientOptions {
  baseUrl: string;
  token: string;
  onEvent: (event: unknown) => void;
  // 📥 Frames replayed before the first `ready` boundary of the
  // first connection are pre-startup history, not live events;
  // they go here so the caller can baseline them without
  // notifying (Aegis Bot common spec, B-2). Defaults to onEvent.
  onReplay?: (event: unknown) => void;
  onConnectionChange?: (connected: boolean) => void;
  fetchFn?: typeof fetch;
}

export class A2sClient {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly onEvent: (event: unknown) => void;
  private readonly onReplay?: (event: unknown) => void;
  private readonly onConnectionChange?: (connected: boolean) => void;
  private readonly fetchFn: typeof fetch;
  private readonly frameErrorLog = new LogThrottle(100);

  private abort: AbortController | null = null;
  private stopped = false;
  private seeded = false;
  private lastUpdatedAt: string | null = null;
  // 📥 True until the first `ready` frame of the first connection:
  // everything before it is the hub's retained replay.
  private replayPending = true;

  connected = false;
  eventsReceived = 0;

  constructor(options: A2sClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.onEvent = options.onEvent;
    this.onReplay = options.onReplay;
    this.onConnectionChange = options.onConnectionChange;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  private headers(): Record<string, string> {
    return { Authorization: `Bearer ${this.token}` };
  }

  private setConnected(value: boolean): void {
    if (this.connected === value) return;
    this.connected = value;
    this.onConnectionChange?.(value);
  }

  // 📥 Fetch retained events, optionally only those updated after
  // the given timestamp (ISO 8601 or epoch ms, as accepted by A.A.S).
  async fetchEvents(since?: string | null, limit = 200): Promise<unknown[]> {
    const q = new URLSearchParams();
    if (since) q.set("since", since);
    q.set("limit", String(limit));
    const res = await this.fetchFn(`${this.baseUrl}/v1/events?${q.toString()}`, {
      headers: this.headers(),
    });
    if (!res.ok) throw new Error(`A2S /v1/events returned ${res.status}`);
    const body = (await res.json()) as { events?: unknown[] };
    return Array.isArray(body.events) ? body.events : [];
  }

  private trackUpdatedAt(event: unknown): void {
    if (typeof event === "object" && event !== null) {
      const updatedAt = (event as { updatedAt?: unknown }).updatedAt;
      if (typeof updatedAt === "string" && (this.lastUpdatedAt === null || updatedAt > this.lastUpdatedAt)) {
        this.lastUpdatedAt = updatedAt;
      }
    }
  }

  private deliver(event: unknown): void {
    this.trackUpdatedAt(event);
    this.eventsReceived++;
    this.onEvent(event);
  }

  // 🌱 First-sync seeding: take the currently retained events as
  // already-known so a fresh start does not re-alert history. The
  // handler callback is NOT invoked for seeded events; the caller
  // passes them through its own baseline recording instead.
  async seedFromRest(onSeed: (event: unknown) => void): Promise<void> {
    const events = await this.fetchEvents(null, 200);
    for (const event of events) {
      this.trackUpdatedAt(event);
      onSeed(event);
    }
    this.seeded = true;
  }

  // 🔄 Start the connect → recover → stream loop. Runs until stop().
  async run(): Promise<void> {
    this.stopped = false;
    let backoffMs = 1000;
    while (!this.stopped) {
      try {
        if (this.seeded && this.lastUpdatedAt) {
          const missed = await this.fetchEvents(this.lastUpdatedAt, 200);
          for (const event of sortByUpdatedAt(missed)) this.deliver(event);
        }
        await this.streamOnce();
        backoffMs = 1000;
      } catch (err) {
        if (this.stopped) break;
        logError("a2s", `connection error: ${(err as Error).message}`);
      }
      this.setConnected(false);
      if (this.stopped) break;
      await new Promise((resolve) => setTimeout(resolve, backoffMs));
      backoffMs = Math.min(backoffMs * 2, 60000);
    }
  }

  private async streamOnce(): Promise<void> {
    this.abort = new AbortController();
    const res = await this.fetchFn(`${this.baseUrl}/v1/stream`, {
      headers: this.headers(),
      signal: this.abort.signal,
    });
    if (!res.ok || !res.body) throw new Error(`A2S /v1/stream returned ${res.status}`);
    this.setConnected(true);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const { frames, rest } = parseSseFrames(buffer);
      buffer = rest;
      for (const frame of frames) {
        if (frame.event === "ready") {
          // 🏁 The first ready boundary ends the retained replay
          // of the first connection; later frames are live.
          this.replayPending = false;
          continue;
        }
        if (!frame.data) continue;
        try {
          const event: unknown = JSON.parse(frame.data);
          if (this.replayPending && this.onReplay) {
            // 📥 Pre-startup history: baseline it, never notify.
            // Still tracked so since= recovery stays accurate.
            this.trackUpdatedAt(event);
            this.onReplay(event);
          } else {
            this.deliver(event);
          }
        } catch {
          // 🔇 Broken frames are logged without content, throttled
          // to the first occurrence and every 100th after that.
          if (this.frameErrorLog.next()) {
            logError("a2s", `ignored an unparseable SSE frame (occurrence ${this.frameErrorLog.total})`);
          }
        }
      }
    }
  }

  stop(): void {
    this.stopped = true;
    this.abort?.abort();
    this.setConnected(false);
  }
}
