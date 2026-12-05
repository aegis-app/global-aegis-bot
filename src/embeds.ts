// ==========================================
// 🧩 Alert embed construction
// ==========================================
// 📌 Pure builders returning discord.js EmbedBuilder instances.
// Everything is English; times are shown in UTC plus a relative
// Discord timestamp so readers see "x minutes ago" in their own
// client.

import { EmbedBuilder } from "discord.js";
import { classifyRegion, REGION_NAMES } from "./regions.js";
import type { Subscription } from "./store.js";
import { quakeOriginMs, type QuakeEvent } from "./types.js";

// 📌 Footer for non-alert embeds (status, latest, help).
export const FOOTER_TEXT = "Global Aegis | Data via A.A.S (Aegis Alert Service)";

// 📌 Alert footer (Aegis Bot common spec): name the actual
// source agencies that contributed to this event, plus the
// A.A.S route the data took — not just the brand.
export function alertFooterText(event: QuakeEvent): string {
  return `Global Aegis | Data: ${sourceNames(event.sources)} via A.A.S (Aegis Alert Service)`;
}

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
  // 📌 The DMDSS route carries JMA telegrams, so it names the
  // same agency as the P2P route (aegis-bot's attribution does
  // the same). Without this entry the raw route id leaked into
  // the Sources field and footer.
  dmdss: "JMA",
};

// 📡 Human-readable agency names for the Sources field.
// 📌 Source ids are internal route identifiers: an id with no
// display name must never render raw, so unknown ids fall back
// to a neutral label instead of the id itself.
export function sourceNames(sources: readonly string[]): string {
  if (sources.length === 0) return "Unknown";
  return sources.map((s) => SOURCE_NAMES[s.toLowerCase()] ?? "Unknown source").join(", ");
}

// 🌍 The alert embed for one foreign quake event.
export function buildAlertEmbed(event: QuakeEvent): EmbedBuilder {
  const region = classifyRegion(event.lat, event.lon);
  const title =
    event.magnitude === null
      ? `Earthquake — ${event.hypocenter}`
      : `${magnitudeLabel(event.magnitude)} Earthquake — ${event.hypocenter}`;
  const embed = new EmbedBuilder().setTitle(title).setColor(magnitudeColor(event.magnitude)).setFooter({ text: alertFooterText(event) });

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

// ------------------------------------------
// ⌨️ Command response embeds (/help, /status, /latest)
// ------------------------------------------

// 🕐 Compact uptime for /status ("3d 4h", "5h 12m", "42s").
export function formatUptime(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

// ❓ The /help embed: what the bot does and every command.
export function buildHelpEmbed(): EmbedBuilder {
  return new EmbedBuilder()
    .setTitle("Global Aegis — Help")
    .setDescription(
      "Global Aegis posts worldwide earthquake alerts from A.A.S (Aegis Alert Service) into subscribed channels. " +
        "Alerts cover foreign (non-Japan) earthquakes only; Japan alerts are handled by the sister bot A.E.G.I.S.",
    )
    .addFields(
      {
        name: "/subscribe [min_magnitude] [region]",
        value: "Subscribe this channel to worldwide earthquake alerts (defaults: M5.0+, all regions). Requires Manage Channels.",
      },
      { name: "/unsubscribe", value: "Remove this channel's subscription. Requires Manage Channels." },
      { name: "/subscriptions", value: "List this server's subscriptions." },
      { name: "/latest", value: "Show the most recent worldwide earthquakes seen." },
      { name: "/status", value: "Show the A.A.S connection state, uptime and this channel's subscription." },
      { name: "/test", value: "Post a labelled test alert to this channel. Requires Manage Channels." },
    )
    .setFooter({ text: FOOTER_TEXT });
}

export interface StatusInfo {
  connected: boolean;
  uptimeMs: number;
  eventsReceived: number;
  foreignSeen: number;
  totalSubscriptions: number;
  // 📌 This channel's own subscription, if it has one — the
  // first thing an operator checks after inviting the bot.
  channelSubscription: Subscription | undefined;
}

// 📊 The /status embed (common minimum: connection, uptime,
// this channel's subscription state).
export function buildStatusEmbed(info: StatusInfo): EmbedBuilder {
  const channel = info.channelSubscription
    ? `Subscribed — M${info.channelSubscription.minMagnitude.toFixed(1)}+, ${
        info.channelSubscription.region === "all" ? "All regions" : REGION_NAMES[info.channelSubscription.region]
      }`
    : "Not subscribed — run /subscribe here to receive alerts";
  return new EmbedBuilder()
    .setTitle("Global Aegis status")
    .addFields(
      { name: "A.A.S connection", value: info.connected ? "Connected" : "Reconnecting", inline: true },
      { name: "Uptime", value: formatUptime(info.uptimeMs), inline: true },
      { name: "Events received", value: String(info.eventsReceived), inline: true },
      { name: "Foreign quakes seen", value: String(info.foreignSeen), inline: true },
      { name: "Subscriptions", value: String(info.totalSubscriptions), inline: true },
      { name: "This channel", value: channel, inline: false },
    )
    .setFooter({ text: FOOTER_TEXT });
}

// 📰 The /latest embed: newest-first recent foreign quakes.
export function buildLatestEmbed(events: QuakeEvent[]): EmbedBuilder {
  const lines = events.map((e) => {
    const originMs = quakeOriginMs(e);
    const when = originMs !== null ? `<t:${Math.floor(originMs / 1000)}:R>` : (e.originTime ?? e.time);
    const region = REGION_NAMES[classifyRegion(e.lat, e.lon)];
    return `**${magnitudeLabel(e.magnitude)}** — ${e.hypocenter} (${region}, ${when})`;
  });
  return new EmbedBuilder()
    .setTitle("Latest worldwide earthquakes")
    .setDescription(lines.join("\n"))
    .setFooter({ text: FOOTER_TEXT });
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
