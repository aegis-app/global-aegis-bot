// ==========================================
// 🗄️ Subscription store (JSON, atomic save)
// ==========================================
// 📌 One subscription per Discord channel, persisted to
// data/subscriptions.json. Saves are atomic (write to a temp file,
// then rename) and a corrupt file is moved aside and recovered
// from empty rather than crashing the bot.

import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { logError } from "./log.js";
import { classifyRegion, REGION_IDS, type RegionId } from "./regions.js";
import type { QuakeEvent } from "./types.js";

export interface Subscription {
  guildId: string;
  channelId: string;
  // 📏 Minimum magnitude to notify. Default 5.0.
  minMagnitude: number;
  // 🌍 Region filter: "all" or a RegionId.
  region: RegionId | "all";
  createdAt: string;
  updatedAt: string;
}

export const DEFAULT_MIN_MAGNITUDE = 5.0;
export const DEFAULT_REGION: Subscription["region"] = "all";

// 🔍 Should this subscription receive an alert for this quake?
// Events with unknown magnitude never notify (they are still
// journaled for /latest). Region "all" matches every region.
export function matchesSubscription(sub: Subscription, event: QuakeEvent): boolean {
  if (event.magnitude === null) return false;
  if (event.magnitude < sub.minMagnitude) return false;
  if (sub.region === "all") return true;
  return classifyRegion(event.lat, event.lon) === sub.region;
}

function validSubscription(value: unknown): Subscription | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;
  if (typeof v.guildId !== "string" || typeof v.channelId !== "string") return null;
  const minMagnitude =
    typeof v.minMagnitude === "number" && Number.isFinite(v.minMagnitude) ? v.minMagnitude : DEFAULT_MIN_MAGNITUDE;
  // 🌍 The region is a closed set of ids. An unknown id would
  // silently match nothing forever, so the record is dropped
  // like any other invalid record (Aegis Bot common spec).
  const regionValue = typeof v.region === "string" ? v.region : DEFAULT_REGION;
  if (regionValue !== "all" && !(REGION_IDS as readonly string[]).includes(regionValue)) return null;
  const region = regionValue as Subscription["region"];
  // 🕐 Missing timestamps default to load time, not the epoch —
  // 1970 values would confuse ordering and display downstream.
  const now = new Date().toISOString();
  return {
    guildId: v.guildId,
    channelId: v.channelId,
    minMagnitude,
    region,
    createdAt: typeof v.createdAt === "string" ? v.createdAt : now,
    updatedAt: typeof v.updatedAt === "string" ? v.updatedAt : now,
  };
}

export class SubscriptionStore {
  private subs = new Map<string, Subscription>();

  constructor(private readonly filePath: string) {}

  // 📥 Load from disk. A missing file means no subscriptions yet;
  // a corrupt file is preserved as <path>.corrupt-<ts> and the
  // store starts empty.
  load(): void {
    let raw: string;
    try {
      raw = readFileSync(this.filePath, "utf8");
    } catch {
      return;
    }
    try {
      const parsed = JSON.parse(raw) as { subscriptions?: unknown[] };
      const list = Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [];
      this.subs.clear();
      for (const item of list) {
        const sub = validSubscription(item);
        if (sub) this.subs.set(sub.channelId, sub);
      }
    } catch {
      const aside = `${this.filePath}.corrupt-${Date.now()}`;
      try {
        renameSync(this.filePath, aside);
        logError("store", `corrupt subscriptions file moved aside to ${aside}`);
      } catch {
        logError("store", "corrupt subscriptions file could not be moved aside; starting empty");
      }
      this.subs.clear();
    }
  }

  // 💾 Atomic save: write a temp file in the same directory, rename.
  save(): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    const body = JSON.stringify({ subscriptions: [...this.subs.values()] }, null, 2);
    writeFileSync(tmp, body + "\n", "utf8");
    renameSync(tmp, this.filePath);
  }

  // ➕ Create or replace the subscription for a channel.
  upsert(input: { guildId: string; channelId: string; minMagnitude?: number; region?: Subscription["region"] }): Subscription {
    const now = new Date().toISOString();
    const existing = this.subs.get(input.channelId);
    const sub: Subscription = {
      guildId: input.guildId,
      channelId: input.channelId,
      minMagnitude: input.minMagnitude ?? existing?.minMagnitude ?? DEFAULT_MIN_MAGNITUDE,
      region: input.region ?? existing?.region ?? DEFAULT_REGION,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.subs.set(sub.channelId, sub);
    this.save();
    return sub;
  }

  // ➖ Remove the subscription for a channel. True when one existed.
  remove(channelId: string): boolean {
    const existed = this.subs.delete(channelId);
    if (existed) this.save();
    return existed;
  }

  get(channelId: string): Subscription | undefined {
    return this.subs.get(channelId);
  }

  forGuild(guildId: string): Subscription[] {
    return [...this.subs.values()].filter((s) => s.guildId === guildId);
  }

  all(): Subscription[] {
    return [...this.subs.values()];
  }

  get count(): number {
    return this.subs.size;
  }

  // 📣 All subscriptions that should receive this quake.
  matching(event: QuakeEvent): Subscription[] {
    return this.all().filter((sub) => matchesSubscription(sub, event));
  }
}
