// ==========================================
// 🧩 Alert embed construction
// ==========================================
// 📌 Pure builders returning discord.js EmbedBuilder instances.
// Everything is English; times are shown in UTC plus a relative
// Discord timestamp so readers see "x minutes ago" in their own
// client.

import { EmbedBuilder } from "discord.js";
import { classifyRegion, REGION_NAMES } from "./regions.js";
import { quakeOriginMs, type QuakeEvent } from "./types.js";

export const FOOTER_TEXT = "Global Aegis | Data via A.A.S (Aegis Alert System)";

// 🎨 Alert colour by magnitude band.
export function magnitudeColor(magnitude: number | null): number {
  if (magnitude === null) return 0x95a5a6;
  if (magnitude < 5.5) return 0x2ecc71;
  if (magnitude < 6.5) return 0xf1c40f;
  if (magnitude < 7.5) return 0xe67e22;
  return 0xe74c3c;
}

// 🏷️ "M6.2" style label; "M?" when the magnitude is unknown.
export function magnitudeLabel(magnitude: number | null): string {
  return magnitude === null ? "M?" : `M${magnitude.toFixed(1)}`;
}

const SOURCE_NAMES: Record<string, string> = {
  usgs: "USGS",
  emsc: "EMSC",
  bmkg: "BMKG",
  cwa: "Taiwan CWA",
  p2p: "JMA",
};

// 📡 Human-readable agency names for the Sources field.
export function sourceNames(sources: readonly string[]): string {
  if (sources.length === 0) return "Unknown";
  return sources.map((s) => SOURCE_NAMES[s.toLowerCase()] ?? s).join(", ");
}

// 🌍 The alert embed for one foreign quake event.
export function buildAlertEmbed(event: QuakeEvent): EmbedBuilder {
  const region = classifyRegion(event.lat, event.lon);
  const title =
    event.magnitude === null
      ? `Earthquake — ${event.hypocenter}`
      : `${magnitudeLabel(event.magnitude)} Earthquake — ${event.hypocenter}`;
  const embed = new EmbedBuilder().setTitle(title).setColor(magnitudeColor(event.magnitude)).setFooter({ text: FOOTER_TEXT });

  const originMs = quakeOriginMs(event);
  if (originMs !== null) {
    const iso = new Date(originMs).toISOString().replace("T", " ").slice(0, 19) + " UTC";
    const unix = Math.floor(originMs / 1000);
    embed.addFields({ name: "Origin Time", value: `${iso} (<t:${unix}:R>)`, inline: false });
    embed.setTimestamp(new Date(originMs));
  } else {
    embed.addFields({ name: "Origin Time", value: event.originTime ?? event.time, inline: false });
  }

  embed.addFields({
    name: "Depth",
    value: event.depthKm === null ? "Unknown" : `${event.depthKm} km`,
    inline: true,
  });

  if (event.lat !== null && event.lon !== null) {
    const mapsUrl = `https://www.google.com/maps?q=${event.lat},${event.lon}`;
    embed.addFields({
      name: "Location",
      value: `${event.lat.toFixed(2)}, ${event.lon.toFixed(2)} — [Google Maps](${mapsUrl})`,
      inline: true,
    });
  }

  embed.addFields({ name: "Region", value: REGION_NAMES[region], inline: true });
  embed.addFields({ name: "Sources", value: sourceNames(event.sources), inline: true });

  if (event.tsunamiText) {
    embed.addFields({ name: "Tsunami", value: event.tsunamiText, inline: false });
  }

  return embed;
}

// 🧪 A clearly-labelled synthetic event for /test.
export function buildTestEvent(): QuakeEvent {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const stamp = `${now.getUTCFullYear()}/${pad(now.getUTCMonth() + 1)}/${pad(now.getUTCDate())} ${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
  return {
    kind: "quake",
    key: "test:global-aegis",
    updatedAt: now.toISOString(),
    telegramId: "test",
    time: stamp,
    announcedTime: stamp,
    originTime: now.toISOString(),
    hypocenter: "TEST ALERT — Example Hypocenter (not a real earthquake)",
    magnitude: 6.2,
    depthKm: 35,
    maxScale: -1,
    tsunamiKind: "None",
    tsunamiText: null,
    foreign: true,
    lat: -15.5,
    lon: -172.8,
    sources: ["usgs"],
  };
}
